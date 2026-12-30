# Changelog

All notable changes to this addon are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.0.0/) and the project follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.3.0] - 2026-12-30

### Changed

- Bonds that cannot be priced (no purchase day, several purchase days, unknown series and the cases
  below) are now reported in the startup notification, not only on the addon page.
- The listing description says that prices update automatically at startup.

### Fixed

- Purchase days are read from the lots (`portfolio.getHolding`, a new permission). Before, the
  addon used the single opening date of the position, which could be wrong and hid several
  purchases of one asset. That date is no longer used: without lots, the day comes from the asset
  name or symbol, or has to be entered on the addon page.
- No quotes are written when the detected purchase day does not fit the series, until you enter the
  day on the addon page. Before, there was only a warning.
- Assets in a currency other than PLN are skipped. Before, PLN prices were saved in the asset's
  currency.

Quotes already saved are not changed. If a purchase day was wrong, use “Check stored quotes” →
“Overwrite with calculated values” once it is corrected.

## [1.2.0] - 2026-12-16

### Changed

- Addon page laid out the same way in both addons: header with title, short subtitle and actions;
  the table on its own; last refresh and other details under the table.
- Positions show logo, symbol and name, and open the holding in Wealthfolio when clicked.

## [1.1.1] - 2026-12-15

### Fixed

- Rates of interest periods starting in March. They come from January's CPI, which GUS revises
  every March; the Ministry of Finance uses the first reading, the addon used the revised one
  (0.1–0.6 pp off). First readings since 2011 are now bundled, and a January value already
  downloaded is no longer replaced by the revision. Quotes written before can be corrected with
  “Check stored quotes” → “Overwrite with calculated values”.

## [1.1.0] - 2026-12-15

### Added

- English interface and translations in `src/locales/*.json`. The language follows Wealthfolio's
  setting; Polish texts are used once Wealthfolio offers Polish, English until then.
- Polish README (`README.pl.md`), shipped in the zip together with the licence.

### Changed

- Addon name in the manifest is now “Polish Treasury Bonds” (the sidebar shows “Obligacje
  skarbowe” in Polish).
- Dates, numbers and amounts are formatted for the interface language.
- README rewritten: setup, calculation rules, permissions, troubleshooting, development.

## [1.0.0] - 2026-12-15

### Added

- Daily valuation of EDO, COI, ROS, ROD and TOS bonds following the issue letters, written as
  manual quotes at startup.
- Series detection from asset name or symbol; purchase day from the buy transaction.
- Bundled first-year rates and margins of all series maturing in 2020 or later; CPI from GUS.
- Addon page: per-asset overrides, refresh, check and overwrite of stored quotes, manual CPI,
  new series, COI coupon reminders.

[Unreleased]: https://github.com/dsyncerek/wealthfolio-polish-treasury-bonds/compare/v1.3.0...HEAD
[1.3.0]: https://github.com/dsyncerek/wealthfolio-polish-treasury-bonds/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/dsyncerek/wealthfolio-polish-treasury-bonds/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/dsyncerek/wealthfolio-polish-treasury-bonds/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/dsyncerek/wealthfolio-polish-treasury-bonds/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/dsyncerek/wealthfolio-polish-treasury-bonds/releases/tag/v1.0.0
