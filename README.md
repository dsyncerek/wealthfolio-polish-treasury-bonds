# Obligacje skarbowe — Wealthfolio addon

Daily prices for Polish retail treasury bonds (**EDO, COI, ROS, ROD, TOS**) in
[Wealthfolio](https://wealthfolio.app). The addon computes the value of each bond with accrued
interest, exactly as the issue letter (_list emisyjny_) defines it, and stores it as a manual
quote. It runs every time Wealthfolio starts, so valuations stay current without any scripts.

_Polski opis poniżej._

## How it works

- **Finds your bonds** in all active accounts. The series is read from the asset name or symbol
  (`EDO0336`, `EDO-0336`, `COI-240330`, …); the purchase day comes from the buy transaction.
- **Values them** with the rules of the issue letter: interest accrues linearly in each annual
  period (N · r · days / days-in-period, rounded to the grosz); EDO, ROS, ROD and TOS capitalise
  yearly; COI pays a coupon and returns to 100 zł at every anniversary. From year 2 the rate of
  inflation-linked bonds is the CPI y/y published by GUS in the month before the period starts
  (floored at 0) plus the series margin.
- **Writes the missing days** (from the day after the last manual quote up to today) as `MANUAL`
  quotes, in the same format Wealthfolio uses when you enter a price by hand.
- **Reminds you about COI coupons**, which you record yourself as an `INTEREST` activity with
  the amount actually paid (net of tax outside IKE/IKZE).

The first-year rate and margin of every series maturing in 2020 or later (618 series) are bundled
with the addon. They
come from the issue letters published at [obligacjeskarbowe.pl](https://www.obligacjeskarbowe.pl).
Inflation is downloaded from [stat.gov.pl](https://stat.gov.pl), the only network host the addon
uses. GUS renames the CSV with every release, so the addon reads the current link from the GUS page.

## One asset per purchase day

The value of a bond depends on the day it was bought, but Wealthfolio keeps one price per asset
per day. **Each purchase day must therefore be a separate asset**, e.g. `EDO-020336` and
`EDO-160336` for EDO0336 bought on 2 and 16 March 2026. Several purchases on the same day can share
one asset. If an asset has buys on different days, the addon reports it and does not price it.

Any naming works as long as the series can be recognised; otherwise set the series and purchase
day by hand on the addon page.

## The addon page

_Obligacje skarbowe_ in the sidebar shows every bond with its series, purchase day, maturity,
today's price and last stored quote, and lets you:

- correct the series or purchase day, or switch an asset off;
- refresh prices now;
- check all stored manual quotes against the computed values and overwrite the ones that differ;
- enter CPI by hand when GUS has not published it yet, and add a series newer than the bundled
  table;
- mark COI coupons as recorded.

## Install

Download the zip from the [releases](https://github.com/dsyncerek/wealthfolio-polish-treasury-bonds/releases) and install it in Wealthfolio under
_Settings → Addons_. Wealthfolio 3.13 or newer is required. When installing, approve the
permissions (accounts, holdings, asset profile, quotes) and network access to `stat.gov.pl`.

## Develop

```bash
pnpm install
pnpm test        # unit tests, including reference prices
pnpm type-check
pnpm format      # Prettier (CI runs format:check)
pnpm bundle      # dist/<name>-<version>.zip
pnpm dev:server  # live reload into a running Wealthfolio (see the Wealthfolio addon docs)
```

`scripts/fetch-series.py` rebuilds `src/data/series.json` from the issue letters (macOS only,
it reads the PDFs with PDFKit).

Limitations: early redemption fees and taxes are not modelled. The price is the bond's value with
accrued interest, not the amount paid out on early redemption.

---

## Po polsku

Dodatek do Wealthfolio, który codziennie zapisuje wartość obligacji skarbowych (EDO, COI, ROS,
ROD, TOS) z narosłymi odsetkami, liczoną według listu emisyjnego. Działa przy każdym uruchomieniu
aplikacji.

- Seria jest rozpoznawana z nazwy lub symbolu aktywa (`EDO0336`, `COI-240330` itd.), data zakupu z
  transakcji kupna. Oba można poprawić ręcznie na stronie dodatku.
- **Każdy dzień zakupu to osobne aktywo**, bo cena zależy od dnia zakupu.
- Od 2. roku: inflacja r/r z GUS ogłoszona w miesiącu przed początkiem okresu (min. 0) + marża.
  Gdy GUS jeszcze jej nie podał, można ją wpisać ręcznie.
- Kupon COI trzeba zapisać samodzielnie jako odsetki (INTEREST) w kwocie, która wpłynęła na konto;
  dodatek o nim przypomina.
- Stopy 1. roku i marże wszystkich serii z terminem wykupu od 2020 r. są w dodatku; nowszą serię można dopisać na
  stronie dodatku.

## License

MIT
