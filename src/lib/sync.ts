import type { HostAPI, Quote } from "@wealthfolio/addon-sdk";
import { Bond, MissingCpiError, parseSeries, type Coupon } from "./bond";
import {
  findGusCsvUrl,
  GUS_CPI_FALLBACK,
  GUS_CPI_PAGE,
  JANUARY_FIRST_READING,
  mergeGusCpi,
  monthKey,
  parseGusCpiCsv,
  type MonthKey,
} from "./cpi";
import { addDays, eachDay, today, toDay, type Day } from "./dates";
import { detectDateInText, detectSeries, purchaseFromSeriesDay, purchaseMatchesSeries } from "./detect";
import { t } from "./i18n";
import { loadCpiCache, loadSettings, saveCpiCache, saveLastRun, seriesTerms, type Settings } from "./store";

/** The subset of the host API the addon uses. */
export type Api = Pick<HostAPI, "accounts" | "portfolio" | "assets" | "quotes" | "network" | "storage" | "logger">;

export type PurchaseSource = "settings" | "lots" | "name" | "symbol";

export interface BondPosition {
  assetId: string;
  symbol: string;
  name: string;
  /** Host instrument fields used for the logo (not part of the SDK's Instrument type). */
  instrumentType?: string | null;
  exchangeMic?: string | null;
  currency: string;
  quantity: number;
  accounts: string[];
  /** Accounts holding the asset, used to read its lots. */
  accountIds: string[];
  /** Distinct acquisition days of the open lots. */
  lotDays: Day[];
  /** Some account gave no lots (it is not tracked by transactions), so `lotDays` may be incomplete. */
  lotsIncomplete: boolean;
  disabled: boolean;
  series?: string;
  seriesFromSettings: boolean;
  purchase?: Day;
  purchaseSource?: PurchaseSource;
  bond?: Bond;
  /** Why the addon cannot price this position (shown to the user). */
  problem?: string;
  /** The series is valid but its first-year rate and margin are unknown. */
  unknownSeries?: boolean;
  /** Non-blocking remark, e.g. purchase day outside the series month. */
  warning?: string;
  lastManual?: Day;
  lastManualPrice?: number;
  manualCount: number;
}

export interface CouponNotice extends Coupon {
  assetId: string;
  symbol: string;
  quantity: number;
  key: string;
}

export interface SyncResult {
  written: number;
  perAsset: Record<string, { from: Day; to: Day; count: number }>;
  errors: string[];
  coupons: CouponNotice[];
  missingCpi: MonthKey[];
}

/** Prices are calculated in PLN; assets in any other currency are never written. */
const BOND_CURRENCY = "PLN";

const CPI_MAX_AGE_MS = 12 * 3_600_000;

/** CPI lookup backed by hand-entered values and a cached copy of the GUS file. */
export class CpiSource {
  private data: Record<MonthKey, number> = {};
  private overrides: Record<MonthKey, number> = {};
  private fetchedAt?: string;
  private refreshed = false;

  constructor(private readonly api: Api) {}

  async load(settings: Settings): Promise<void> {
    const cache = await loadCpiCache(this.api.storage);
    this.data = { ...(cache?.data ?? {}) };
    this.fetchedAt = cache?.fetchedAt;
    this.overrides = settings.cpi;
  }

  get lastFetch(): string | undefined {
    return this.fetchedAt;
  }

  lookup = (year: number, month: number): number | undefined => {
    const key = monthKey(year, month);
    return this.overrides[key] ?? JANUARY_FIRST_READING[key] ?? this.data[key];
  };

  /** Downloads the GUS file again if the cache is old, or if forced. Returns an error text on failure. */
  async refresh(force = false): Promise<string | null> {
    if (this.refreshed) return null;
    const age = this.fetchedAt ? Date.now() - Date.parse(this.fetchedAt) : Infinity;
    if (!force && age < CPI_MAX_AGE_MS) return null;
    this.refreshed = true;
    try {
      let url = GUS_CPI_FALLBACK;
      const page = await this.api.network.request({ url: GUS_CPI_PAGE, timeoutSecs: 30 });
      if (page.status === 200) url = findGusCsvUrl(page.body) ?? url;
      else this.api.logger.warn(`GUS page: HTTP ${page.status}, using the fallback file`);
      const response = await this.api.network.request({ url, timeoutSecs: 60 });
      if (response.status !== 200) return `GUS: HTTP ${response.status}`;
      const parsed = parseGusCpiCsv(response.body);
      if (Object.keys(parsed).length < 12) return t("problems.gusUnreadable");
      this.data = mergeGusCpi(this.data, parsed);
      this.fetchedAt = new Date().toISOString();
      await saveCpiCache(this.api.storage, { fetchedAt: this.fetchedAt, data: this.data });
      return null;
    } catch (error) {
      return `GUS: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
}

function quoteDay(quote: Quote): Day | null {
  return toDay(quote.timestamp);
}

/** Finds bond positions across all active accounts and works out their series and purchase day. */
export async function scanPositions(api: Api, settings: Settings, cpi: CpiSource): Promise<BondPosition[]> {
  const accounts = (await api.accounts.getAll()).filter((account) => account.isActive && !account.isArchived);
  const byAsset = new Map<string, BondPosition>();

  for (const account of accounts) {
    const holdings = await api.portfolio.getHoldings(account.id);
    for (const holding of holdings) {
      const instrument = holding.instrument;
      if (!instrument || !(holding.quantity > 0)) continue;
      let position = byAsset.get(instrument.id);
      if (!position) {
        position = {
          assetId: instrument.id,
          symbol: instrument.symbol,
          name: instrument.name ?? "",
          instrumentType: (instrument as { instrumentType?: string | null }).instrumentType ?? "BOND",
          exchangeMic: (instrument as { exchangeMic?: string | null }).exchangeMic ?? null,
          currency: instrument.currency || holding.localCurrency,
          quantity: 0,
          accounts: [],
          accountIds: [],
          lotDays: [],
          lotsIncomplete: false,
          disabled: false,
          seriesFromSettings: false,
          manualCount: 0,
        };
        byAsset.set(instrument.id, position);
      }
      position.quantity += holding.quantity;
      position.accounts.push(account.name);
      position.accountIds.push(account.id);
    }
  }

  const positions: BondPosition[] = [];
  for (const position of byAsset.values()) {
    const own = settings.assets[position.assetId] ?? {};
    const detected = detectSeries(position.name, position.symbol);
    if (!detected && !own.series) {
      // Not a recognisable bond. Keep it only if Wealthfolio classifies it as a bond.
      const profile = await api.assets.getProfile(position.assetId).catch(() => null);
      if (profile?.instrumentType !== "BOND") continue;
    }
    if (!own.purchase) await loadLotDays(api, position);
    position.disabled = Boolean(own.disabled);
    position.series = own.series ?? detected?.series;
    position.seriesFromSettings = Boolean(own.series);
    resolvePurchase(position, own.purchase, detected?.day);
    if (position.currency !== BOND_CURRENCY) {
      position.problem = t("problems.wrongCurrency", { currency: position.currency });
    }
    attachBond(position, settings, cpi);
    positions.push(position);
  }

  await Promise.all(
    positions.map(async (position) => {
      const history = await api.quotes.getHistory(position.assetId);
      for (const quote of history) {
        if (quote.dataSource !== "MANUAL") continue;
        const day = quoteDay(quote);
        if (!day) continue;
        position.manualCount++;
        if (!position.lastManual || day > position.lastManual) {
          position.lastManual = day;
          position.lastManualPrice = Number(quote.close);
        }
      }
    }),
  );

  return positions.sort((a, b) => a.symbol.localeCompare(b.symbol));
}

/**
 * Reads the acquisition days of the open lots. Only `getHolding` returns lots; `getHoldings` leaves
 * them out. A holding's `openDate` is deliberately not used: it is one date for the whole position
 * and need not be the purchase day.
 */
async function loadLotDays(api: Api, position: BondPosition) {
  for (const accountId of position.accountIds) {
    const lots = (await api.portfolio.getHolding(accountId, position.assetId))?.lots ?? [];
    if (!lots.length) position.lotsIncomplete = true;
    for (const lot of lots) {
      const day = toDay(lot.acquisitionDate);
      if (!day) position.lotsIncomplete = true;
      else if (!position.lotDays.includes(day)) position.lotDays.push(day);
    }
  }
  position.lotDays.sort();
}

/** Works out the purchase day: user setting, then lots, then the day written in the name or symbol. */
function resolvePurchase(position: BondPosition, fromSettings: Day | undefined, symbolDay: number | undefined) {
  if (fromSettings) {
    position.purchase = fromSettings;
    position.purchaseSource = "settings";
    return;
  }
  if (position.lotDays.length === 1 && !position.lotsIncomplete) {
    position.purchase = position.lotDays[0];
    position.purchaseSource = "lots";
    return;
  }
  const inName = detectDateInText(position.name);
  const inSymbol = position.series && symbolDay ? purchaseFromSeriesDay(position.series, symbolDay) : null;
  const written = inName ?? inSymbol;
  // Lots known only for some accounts must agree with the day written in the name or symbol.
  const days = [...position.lotDays];
  if (written && position.lotsIncomplete && !days.includes(written)) days.push(written);
  if (days.length > 1) {
    position.problem = t("problems.multiplePurchases", { days: days.sort().join(", ") });
    return;
  }
  if (written) {
    position.purchase = written;
    position.purchaseSource = inName ? "name" : "symbol";
  }
}

function attachBond(position: BondPosition, settings: Settings, cpi: CpiSource) {
  if (position.problem) return;
  if (!position.series || !parseSeries(position.series)) {
    position.problem = t("problems.noSeries");
    return;
  }
  if (!position.purchase) {
    position.problem = t("problems.noPurchase");
    return;
  }
  const matches = purchaseMatchesSeries(position.series, position.purchase);
  if (!matches && position.purchaseSource !== "settings") {
    // A detected day that does not fit the series would give wrong prices, so wait for the user.
    // Clearing it leaves the field empty on the addon page, where the same day can still be confirmed.
    position.problem = t("problems.purchaseUnconfirmed", { purchase: position.purchase, series: position.series });
    position.purchase = undefined;
    position.purchaseSource = undefined;
    return;
  }
  const terms = seriesTerms(settings, position.series);
  if (!terms) {
    position.problem = t("problems.unknownSeries", { series: position.series });
    position.unknownSeries = true;
    return;
  }
  if (!matches) {
    position.warning = t("problems.purchaseOutsideSeries", { purchase: position.purchase, series: position.series });
  }
  position.bond = new Bond(position.series, position.purchase, terms, cpi.lookup);
}

function manualQuote(assetId: string, day: Day, price: number, currency: string): Quote {
  return {
    id: `${assetId}_${day}_MANUAL`,
    createdAt: new Date().toISOString(),
    dataSource: "MANUAL",
    timestamp: `${day}T12:00:00Z`,
    assetId,
    open: price,
    high: price,
    low: price,
    close: price,
    adjclose: price,
    volume: 0,
    currency,
  };
}

export interface SyncOptions {
  /** Recalculate from this day instead of the day after the last stored quote. */
  from?: Day;
  /** Only write days whose stored value differs (used with `from`). */
  onlyChanged?: boolean;
  /** Compute without writing. */
  dryRun?: boolean;
}

/** Writes missing daily quotes for every priced position. */
export async function syncPositions(
  api: Api,
  positions: BondPosition[],
  settings: Settings,
  options: SyncOptions = {},
): Promise<SyncResult> {
  const result: SyncResult = { written: 0, perAsset: {}, errors: [], coupons: [], missingCpi: [] };
  const end = today();

  for (const position of positions) {
    const bond = position.bond;
    if (position.disabled) continue;
    if (!bond) {
      // A recognised bond that gets no quotes must not go unnoticed at startup.
      if (position.series && position.problem) result.errors.push(`${position.symbol}: ${position.problem}`);
      continue;
    }
    const last = bond.maturity > end ? end : addDays(bond.maturity, -1);
    let start = options.from ? options.from : position.lastManual ? addDays(position.lastManual, 1) : bond.purchase;
    if (start < bond.purchase) start = bond.purchase;

    const stored = new Map<Day, number>();
    if (options.onlyChanged) {
      for (const quote of await api.quotes.getHistory(position.assetId)) {
        const day = quoteDay(quote);
        if (quote.dataSource === "MANUAL" && day) stored.set(day, Number(quote.close));
      }
    }

    let count = 0;
    let first: Day | undefined;
    let lastWritten: Day | undefined;
    try {
      for (const day of eachDay(start, last)) {
        const price = bond.price(day);
        if (options.onlyChanged && stored.get(day) === price) continue;
        if (!options.dryRun)
          await api.quotes.update(position.assetId, manualQuote(position.assetId, day, price, position.currency));
        first ??= day;
        lastWritten = day;
        count++;
      }
    } catch (error) {
      if (error instanceof MissingCpiError) {
        const key = monthKey(error.year, error.month);
        if (!result.missingCpi.includes(key)) result.missingCpi.push(key);
        result.errors.push(t("problems.missingCpi", { symbol: position.symbol, month: key }));
      } else {
        result.errors.push(`${position.symbol}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    if (count && first && lastWritten) result.perAsset[position.assetId] = { from: first, to: lastWritten, count };
    result.written += count;

    try {
      for (const coupon of bond.coupons(addDays(bond.purchase, -1), end)) {
        const key = `${position.assetId}:${coupon.day}`;
        if (settings.acknowledgedCoupons.includes(key)) continue;
        result.coupons.push({
          ...coupon,
          assetId: position.assetId,
          symbol: position.symbol,
          quantity: position.quantity,
          key,
        });
      }
    } catch {
      // A coupon whose rate is not known yet is reported through the missing CPI error above.
    }
  }

  if (!options.dryRun) {
    await saveLastRun(api.storage, { at: new Date().toISOString(), written: result.written, errors: result.errors });
  }
  return result;
}

export interface Mismatch {
  day: Day;
  stored: number;
  expected: number | null;
}

/** Compares stored MANUAL quotes with computed values. */
export async function checkPosition(api: Api, position: BondPosition): Promise<Mismatch[]> {
  const bond = position.bond;
  if (!bond) return [];
  const out: Mismatch[] = [];
  for (const quote of await api.quotes.getHistory(position.assetId)) {
    const day = quoteDay(quote);
    if (quote.dataSource !== "MANUAL" || !day) continue;
    let expected: number | null = null;
    try {
      expected = bond.isAlive(day) ? bond.price(day) : null;
    } catch {
      expected = null;
    }
    if (expected === null || Math.abs(expected - Number(quote.close)) > 0.0001)
      out.push({ day, stored: Number(quote.close), expected });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

/** Full run used at startup and by the "refresh" button. */
export async function runSync(api: Api, options: SyncOptions & { forceCpi?: boolean } = {}) {
  const settings = await loadSettings(api.storage);
  const cpi = new CpiSource(api);
  await cpi.load(settings);
  const cpiError = await cpi.refresh(options.forceCpi);
  let positions = await scanPositions(api, settings, cpi);
  let result = await syncPositions(api, positions, settings, options);
  if (result.missingCpi.length && !options.forceCpi) {
    // The cached file may predate the newest GUS release: fetch it once more and retry.
    const before = cpi.lastFetch;
    await cpi.refresh(true);
    if (cpi.lastFetch !== before) {
      positions = await scanPositions(api, settings, cpi);
      const retry = await syncPositions(api, positions, settings, options);
      retry.written += result.written;
      result = retry;
    }
  }
  if (cpiError) result.errors.unshift(cpiError);
  return { settings, positions, result, cpiFetchedAt: cpi.lastFetch };
}
