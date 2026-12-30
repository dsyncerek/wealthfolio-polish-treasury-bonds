# Polish Treasury Bonds for Wealthfolio

[![CI](https://github.com/dsyncerek/wealthfolio-polish-treasury-bonds/actions/workflows/ci.yml/badge.svg)](https://github.com/dsyncerek/wealthfolio-polish-treasury-bonds/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/dsyncerek/wealthfolio-polish-treasury-bonds)](https://github.com/dsyncerek/wealthfolio-polish-treasury-bonds/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Wealthfolio 3.13+](https://img.shields.io/badge/Wealthfolio-3.13%2B-informational)

Daily prices of Polish retail treasury bonds (**EDO, COI, ROS, ROD, TOS**) in
[Wealthfolio](https://wealthfolio.app). There is no market price for these bonds, so the addon
calculates the value of each bond with accrued interest, as the issue letter (_list emisyjny_)
defines it, and saves it as a manual quote. It runs every time Wealthfolio starts.

🇵🇱 [Polska wersja](README.pl.md)

## Features

- **Daily valuation** of EDO, COI, ROS, ROD and TOS, accurate to the grosz.
- **Automatic**: missing days are written when Wealthfolio starts. No scripts, no cron.
- **Inflation from GUS**: CPI is downloaded from Statistics Poland (stat.gov.pl) and cached.
- **Bundled bond terms**: first-year rate and margin of all 618 series maturing in 2020 or later.
- **COI coupon reminders**, so you record each coupon payment as interest.
- **Addon page**: correct a series or purchase day, check the stored quotes against the
  calculation and overwrite the ones that differ, enter CPI or a new series by hand.
- **English and Polish** interface.

## Requirements

- Wealthfolio **3.13** or newer.
- Bonds held as assets in **PLN**, one asset per purchase day (see below).

## Installation

1. Download `wealthfolio-polish-treasury-bonds-addon-<version>.zip` from the
   [latest release](https://github.com/dsyncerek/wealthfolio-polish-treasury-bonds/releases/latest).
2. In Wealthfolio, open **Settings → Addons** and install the zip file.
3. Approve the permissions and network access to `stat.gov.pl` (see
   [Permissions and privacy](#permissions-and-privacy)).

To update the addon, install the zip of a newer release the same way. Your settings are kept.

## Setting up your bonds

The value of a bond depends on the day it was bought, but Wealthfolio keeps one price per asset per
day. **Each purchase day must therefore be a separate asset.** Several purchases on the same day
can share one asset.

1. Create the asset with a name or symbol that contains the series, for example:

   | Name or symbol         | Recognised as                                |
   | ---------------------- | -------------------------------------------- |
   | `EDO0336`, `EDO-0336`  | EDO maturing in March 2036                   |
   | `EDO-160336`           | EDO0336 bought on the 16th of the sale month |
   | `COI-240330`           | COI0330 bought on the 24th                   |
   | `EDO0336 (2026-03-16)` | EDO0336 bought on 16 March 2026              |

2. Set the asset currency to **PLN** and its pricing to **manual**, so Wealthfolio does not look
   for a market price elsewhere.
3. Record the purchase as a **Buy** of _n_ bonds at **100 PLN**. The purchase day is read from
   that transaction. In accounts not tracked by transactions, put the day in the name or symbol
   (as above) or enter it on the addon page.

If the series cannot be recognised, set it on the addon page. Assets that Wealthfolio classifies
as bonds are listed there even without a recognisable name.

## Using the addon

**At startup** (5 seconds after Wealthfolio opens) the addon writes the quotes missing since the
last stored one, up to today or the day before maturity. A notification tells you how many quotes
were saved, and whether a COI coupon is due or something needs your attention.

No quotes are written for assets in a currency other than PLN, or when the detected purchase day
does not fit the sale month of the series. In the second case, enter the purchase day on the addon
page to start pricing.

**The addon page** (_Treasury bonds_ in the sidebar) lists every bond with its series, purchase
day, maturity, quantity, last price and status; the last refresh and the GUS download time are
shown under the table. There you can:

- correct the series or purchase day, or turn an asset off;
- **Refresh quotes** now (this also downloads inflation from GUS again);
- **Check stored quotes** against the calculation and overwrite the ones that differ;
- enter inflation by hand when GUS has not published it yet;
- add a series newer than the bundled table (first-year rate and margin from its issue letter);
- mark COI coupons as recorded.

## Recording coupons and redemptions

The addon only writes prices. Record events that move money yourself, with the amounts from your
bank's confirmation:

- **Capitalisation** (EDO, ROS, ROD, TOS): nothing to record, the price grows.
- **COI coupon:** an _Interest_ activity on the bond asset, dated on the purchase anniversary.
  Without it your COI return drops at every anniversary, because the price returns to 100 PLN.
  The addon reminds you, and you can mark the coupon as recorded on its page.
- **Redemption at maturity:** _Sell_ the whole quantity at the gross redemption value per bond
  (COI: 100 PLN, with the last coupon recorded as _Interest_). Record the 19% tax withheld as a
  _Tax_ activity, or enter net amounts, whichever way you keep your accounts. Once the quantity
  is 0, the addon stops writing quotes for the asset.
- **Early redemption:** as above, with the early-redemption fee in the _Sell_ fee.
- **Conversion** (zamiana) into a new series: _Sell_ the old series and _Buy_ the new one at the
  conversion price (e.g. 99.90 PLN) on the same day. The new series is a new asset; the addon
  accepts a conversion bought in the month before the series' sale month.

## How the price is calculated

The rules follow the issue letters published at
[obligacjeskarbowe.pl](https://www.obligacjeskarbowe.pl):

| Bond | Term     | Interest from year 2 | Interest each year   |
| ---- | -------- | -------------------- | -------------------- |
| TOS  | 3 years  | fixed rate           | capitalised          |
| COI  | 4 years  | inflation + margin   | paid out as a coupon |
| ROS  | 6 years  | inflation + margin   | capitalised          |
| EDO  | 10 years | inflation + margin   | capitalised          |
| ROD  | 12 years | inflation + margin   | capitalised          |

- Within each annual period interest accrues linearly: `N × r × days / days in period`, rounded to
  the grosz. `N` is 100 PLN for COI and the capitalised value for the others.
- The first year has the fixed rate of the series. From year 2, the rate is the y/y CPI published
  by GUS in the month before the period starts (the CPI for "period start − 2 months"), floored at
  0, plus the series margin.
- Periods starting in March use January's CPI as GUS first published it. GUS revises January every
  March and its file keeps only the revised value, while the Ministry of Finance sets the rate from
  the first reading. The addon carries the first readings since 2011 and, for later years, keeps
  the January value it downloaded first.
- COI returns to 100 PLN at every anniversary, because the interest is paid out.

The unit tests check the calculation against reference values.

## Permissions and privacy

| Permission                  | Used for                                           |
| --------------------------- | -------------------------------------------------- |
| Accounts: read              | find the accounts that hold bonds                  |
| Portfolio: holdings         | read bond positions and their purchase days        |
| Assets: profile             | check whether an unrecognised asset is a bond      |
| Quotes: read and write      | read stored manual prices and save the daily value |
| Network: `stat.gov.pl` only | download the monthly CPI file from GUS             |

The addon sends nothing about your portfolio anywhere. The only network requests are downloads
from stat.gov.pl (the GUS page and its CPI file), normally at most once every 12 hours.

## Language

The interface follows Wealthfolio's language setting. The addon is translated into English and
Polish; other languages fall back to English. Wealthfolio has no Polish interface yet, so for now
the addon shows English, and switches to Polish once Wealthfolio offers it.

## Limitations

- Early redemption fees and taxes are not modelled. The price is the bond's value with accrued
  interest, not the amount paid out on early redemption.
- COI coupons are not recorded automatically. Record each one yourself as an **Interest**
  activity with the amount that reached your account.
- Series newer than the bundled table need their terms entered once on the addon page.

## Troubleshooting

| Message                        | What to do                                                     |
| ------------------------------ | -------------------------------------------------------------- |
| _Several purchase days_        | Split the asset: one asset per purchase day.                   |
| _Series not recognised_        | Enter the series on the addon page, e.g. `EDO0336`.            |
| _No purchase day_              | Record a Buy, or enter the purchase day on the addon page.     |
| _Purchase day … does not fit_  | Enter the purchase day on the addon page.                      |
| _The asset is in …, not PLN_   | Create the bond as an asset in PLN, or turn this one off.      |
| _Unknown series_               | Add its first-year rate and margin under _New series_.         |
| _No GUS inflation for YYYY-MM_ | GUS has not published it yet: enter it by hand, or wait a day. |
| _GUS: HTTP …_                  | stat.gov.pl was unreachable. The next start tries again.       |

## Development

```bash
pnpm install
pnpm test          # unit tests, including reference prices
pnpm type-check
pnpm format        # Prettier (CI runs format:check)
pnpm bundle        # dist/<name>-<version>.zip
pnpm dev:server    # live reload into a running Wealthfolio (see the Wealthfolio addon docs)
```

```
src/
  addon.tsx          entry point: route, sidebar item, startup sync
  pages/BondsPage.tsx
  lib/bond.ts        valuation rules
  lib/cpi.ts         GUS CPI download and parsing
  lib/detect.ts      series and purchase day detection
  lib/sync.ts        scanning positions and writing quotes
  lib/store.ts       addon settings and caches
  lib/i18n.ts        translations and formatting
  locales/           en.json, pl.json
  data/series.json   first-year rates and margins
scripts/fetch-series.py
```

`scripts/fetch-series.py` rebuilds `src/data/series.json` from the issue letters (macOS only: it
reads the PDFs with PDFKit).

**Translations** live in `src/locales/<language>.json`. To add a language, copy `en.json`,
translate it and add it to `bundles` in `src/lib/i18n.ts`. A test checks that every language has
the same keys and placeholders as English.

### Releasing

1. Bump `version` in `package.json` and `manifest.json`.
2. Move the _Unreleased_ entries in `CHANGELOG.md` under the new version.
3. Push a tag `vX.Y.Z`. GitHub Actions checks the versions, runs the tests, builds the zip and
   publishes the release with the changelog section as notes.

## Disclaimer

This addon is not affiliated with the Polish Ministry of Finance, PKO Bank Polski or GUS. Values
are calculated for tracking purposes and may differ from the issuer's statements. Not investment
or tax advice.

## License

[MIT](LICENSE)
