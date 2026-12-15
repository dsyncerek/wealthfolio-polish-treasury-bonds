import type { StorageAPI } from "@wealthfolio/addon-sdk";
import type { SeriesTerms } from "./bond";
import { percentToBp, type MonthKey } from "./cpi";
import type { Day } from "./dates";
import bundledSeries from "../data/series.json";

/** Per-asset settings chosen by the user; missing fields fall back to detection. */
export interface AssetSettings {
  series?: string;
  purchase?: Day;
  disabled?: boolean;
}

export interface Settings {
  assets: Record<string, AssetSettings>;
  /** CPI y/y entered by hand, in basis points, for months GUS has not published yet. */
  cpi: Record<MonthKey, number>;
  /** Series added by hand: first-period rate and margin in basis points. */
  series: Record<string, { firstBp: number; marginBp: number }>;
  /** Coupons the user has confirmed as recorded: "<assetId>:<day>". */
  acknowledgedCoupons: string[];
}

export interface CpiCache {
  fetchedAt: string;
  data: Record<MonthKey, number>;
}

export interface LastRun {
  at: string;
  written: number;
  errors: string[];
}

const KEYS = { settings: "settings", cpi: "gus-cpi", lastRun: "last-run" } as const;

export const emptySettings = (): Settings => ({ assets: {}, cpi: {}, series: {}, acknowledgedCoupons: [] });

async function readJson<T>(storage: StorageAPI, key: string): Promise<T | null> {
  const raw = await storage.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function loadSettings(storage: StorageAPI): Promise<Settings> {
  return { ...emptySettings(), ...(await readJson<Partial<Settings>>(storage, KEYS.settings)) };
}

export async function saveSettings(storage: StorageAPI, settings: Settings): Promise<void> {
  await storage.set(KEYS.settings, JSON.stringify(settings));
}

export async function loadCpiCache(storage: StorageAPI): Promise<CpiCache | null> {
  return readJson<CpiCache>(storage, KEYS.cpi);
}

export async function saveCpiCache(storage: StorageAPI, cache: CpiCache): Promise<void> {
  await storage.set(KEYS.cpi, JSON.stringify(cache));
}

export async function loadLastRun(storage: StorageAPI): Promise<LastRun | null> {
  return readJson<LastRun>(storage, KEYS.lastRun);
}

export async function saveLastRun(storage: StorageAPI, run: LastRun): Promise<void> {
  await storage.set(KEYS.lastRun, JSON.stringify(run));
}

type BundledSeries = Record<string, { first: string; margin?: string }>;

/** Terms of a series: user-entered first, then the table bundled with the addon. */
export function seriesTerms(settings: Settings, series: string): SeriesTerms | null {
  const custom = settings.series[series];
  if (custom) return { firstBp: custom.firstBp, marginBp: custom.marginBp };
  const bundled = (bundledSeries as unknown as BundledSeries)[series];
  if (!bundled) return null;
  const firstBp = percentToBp(bundled.first);
  const marginBp = bundled.margin === undefined ? 0 : percentToBp(bundled.margin);
  if (firstBp === null || marginBp === null) return null;
  return { firstBp, marginBp };
}
