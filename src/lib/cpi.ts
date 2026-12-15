/**
 * Consumer price index y/y from GUS (Statistics Poland), "Analogiczny miesiąc poprzedniego roku = 100".
 * The CSV is semicolon-separated and encoded in Windows-1250; only ASCII digits and the start of
 * the row label are used here, so a lossy UTF-8 decode is fine.
 */
export const GUS_ORIGIN = "https://stat.gov.pl";

/** Page that links the current CSV; the file name changes with every release (e.g. "…__102026_2.csv"). */
export const GUS_CPI_PAGE =
  GUS_ORIGIN +
  "/obszary-tematyczne/ceny-handel/wskazniki-cen/wskazniki-cen-towarow-i-uslug-konsumpcyjnych-pot-inflacja-/" +
  "miesieczne-wskazniki-cen-towarow-i-uslug-konsumpcyjnych-od-1982-roku/";

/** Old fixed address; GUS stopped updating it in 2025, so it is only a fallback. */
export const GUS_CPI_FALLBACK =
  GUS_ORIGIN +
  "/download/gfx/portalinformacyjny/pl/defaultstronaopisowa/4741/1/1/" +
  "miesieczne_wskazniki_cen_towarow_i_uslug_konsumpcyjnych_od_1982_roku.csv";

/** Finds the CSV link on the GUS page; returns an absolute URL or null. */
export function findGusCsvUrl(html: string): string | null {
  const match = /href="([^"]*miesieczne_wskazniki_cen_towarow_i_uslug_konsumpcyjnych_od_1982_roku[^"]*\.csv)"/i.exec(
    html,
  );
  if (!match) return null;
  const href = match[1].replace(/&amp;/g, "&");
  if (/^https:\/\/stat\.gov\.pl\//.test(href)) return href;
  return href.startsWith("/") ? GUS_ORIGIN + href : null;
}

/** Month key "YYYY-MM". */
export type MonthKey = string;

export function monthKey(year: number, month: number): MonthKey {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** Parses a percentage such as "4.9", "4,90" or "-0.5" into basis points (490, 490, -50). */
export function percentToBp(text: string): number | null {
  const normalised = text.trim().replace(",", ".").replace(/%$/, "").trim();
  if (!/^-?\d+(\.\d+)?$/.test(normalised)) return null;
  return Math.round(Number(normalised) * 100);
}

/** Returns CPI y/y in basis points above 100 per month, e.g. {"2025-03": 490}. */
export function parseGusCpiCsv(csv: string): Record<MonthKey, number> {
  const out: Record<MonthKey, number> = {};
  for (const line of csv.split(/\r?\n/)) {
    const cells = line.split(";");
    if (cells.length < 6 || !cells[2].startsWith("Analogiczny miesi")) continue;
    const year = Number(cells[3]);
    const month = Number(cells[4]);
    const index = percentToBp(cells[5]);
    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12 || index === null) continue;
    out[monthKey(year, month)] = index - 10_000;
  }
  return out;
}

/**
 * January CPI as GUS first published it, where it differs from the file today.
 *
 * GUS revises January every March (new basket weights), and its CSV keeps only the revised
 * figure. The Ministry of Finance sets the rate of interest periods starting in March from the
 * first reading, so these values are taken from the rates in the MF file "Dane dotyczące
 * obligacji detalicznych" (rate − margin of every series with such a period).
 * Years not listed were not revised, or their January reading was at or below zero.
 */
export const JANUARY_FIRST_READING: Record<MonthKey, number> = {
  "2011-01": 380,
  "2014-01": 70,
  "2017-01": 180,
  "2019-01": 90,
  "2020-01": 440,
  "2021-01": 270,
  "2022-01": 920,
  "2023-01": 1720,
  "2024-01": 390,
  "2025-01": 530,
  "2026-01": 220,
};

/**
 * Merges a fresh GUS file into the cached one. January keeps the value seen first, so the March
 * revision does not change the rate of periods already set from the first reading.
 */
export function mergeGusCpi(
  cached: Record<MonthKey, number>,
  fresh: Record<MonthKey, number>,
): Record<MonthKey, number> {
  const out = { ...cached, ...fresh };
  for (const [key, value] of Object.entries(cached)) {
    if (key.endsWith("-01")) out[key] = value;
  }
  return out;
}
