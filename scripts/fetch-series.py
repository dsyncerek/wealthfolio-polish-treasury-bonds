#!/usr/bin/env python3
"""
Rebuilds src/data/series.json: the first-year rate and margin of every bond series, read from the
issue letters (listy emisyjne) published at obligacjeskarbowe.pl.

macOS only: the PDFs are read with PDFKit through a small Swift helper compiled on first use.

    python3 scripts/fetch-series.py            # adds series missing from the file
    python3 scripts/fetch-series.py --all      # downloads and parses every series again
"""
import argparse
import json
import os
import re
import subprocess
import tempfile
import time
import urllib.request
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'src', 'data', 'series.json')
SITE = 'https://www.obligacjeskarbowe.pl'
API = SITE + '/api/modules/treasury-bond-issue-search?issue_id='

# Product: years to maturity. Series name = product + maturity month + 2-digit maturity year.
PRODUCTS = {'EDO': 10, 'COI': 4, 'ROS': 6, 'ROD': 12, 'TOS': 3}
FIRST_MATURITY_YEAR = 2020

SWIFT = r'''
import Foundation
import PDFKit
let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1]))
print(doc?.string ?? "")
'''


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def pdf_tool(workdir):
    src, exe = os.path.join(workdir, 'pdftext.swift'), os.path.join(workdir, 'pdftext')
    with open(src, 'w') as f:
        f.write(SWIFT)
    subprocess.run(['swiftc', '-O', src, '-o', exe], check=True, capture_output=True)
    return exe


def parse(product, text):
    """First-year rate and margin as strings with a dot (e.g. '5.60'), or None."""
    t = re.sub(r'\s+', ' ', text)
    if product == 'TOS':
        m = re.search(r'Oprocentowanie obligacji wynosi (\d+,\d{2}) ?%', t)
        return {'first': m.group(1).replace(',', '.')} if m else None
    first = re.search(r'stopa procentowa wynos\w* (\d+,\d{2}) ?%', t)
    # The margin of later periods is the last "marża w wysokości X%" in the letter. Some older PDFs
    # lose Polish letters when extracted, hence the loose pattern.
    margins = re.findall(r'mar.{0,4}w wysoko.{0,5}?(\d+,\d{2}) ?%', t)
    if not first or not margins:
        return None
    return {'first': first.group(1).replace(',', '.'), 'margin': margins[-1].replace(',', '.')}


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--all', action='store_true', help='parse every series again')
    args = ap.parse_args()

    series = {} if args.all or not os.path.exists(OUT) else json.load(open(OUT))
    last_year = date.today().year + max(PRODUCTS.values()) + 1
    failed = []
    with tempfile.TemporaryDirectory() as tmp:
        tool = pdf_tool(tmp)
        for product, years in PRODUCTS.items():
            for year in range(FIRST_MATURITY_YEAR, last_year + 1):
                for month in range(1, 13):
                    name = f'{product}{month:02d}{year % 100:02d}'
                    if name in series:
                        continue
                    if date(year - years, month, 1) > date.today():
                        break
                    try:
                        meta = json.loads(get(API + name.lower()) or b'null')
                    except Exception:
                        meta = None
                    time.sleep(0.15)
                    if not meta or not meta.get('file_url'):
                        continue
                    pdf = os.path.join(tmp, name + '.pdf')
                    with open(pdf, 'wb') as f:
                        f.write(get(SITE + meta['file_url']))
                    text = subprocess.run([tool, pdf], capture_output=True, text=True).stdout
                    terms = parse(product, text)
                    if terms:
                        series[name] = terms
                        print(name, terms)
                    else:
                        failed.append(name)
                        print(name, 'NOT PARSED')

    ordered = dict(sorted(series.items(), key=lambda kv: (kv[0][:3], kv[0][5:], kv[0][3:5])))
    with open(OUT, 'w') as f:
        json.dump(ordered, f, indent=1)
        f.write('\n')
    print(f'{len(series)} series in {os.path.relpath(OUT, ROOT)}')
    if failed:
        print('Not parsed (add by hand from the PDF):', ', '.join(failed))


if __name__ == '__main__':
    main()
