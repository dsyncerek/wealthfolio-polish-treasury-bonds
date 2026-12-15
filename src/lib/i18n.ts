import { useAddonTranslation } from "@wealthfolio/addon-sdk";
import en from "../locales/en.json";
import pl from "../locales/pl.json";

/**
 * UI texts and number/date formatting.
 *
 * The language follows Wealthfolio's setting; languages the addon has no translation for fall back
 * to English. Wealthfolio has no Polish interface yet, so the Polish texts are used once it does.
 *
 * Code outside React (sidebar label, toasts, sync messages) uses `t` directly; components call
 * `useI18n()` so they re-render when the host language changes.
 */

export type Language = "en" | "pl";
type Bundle = typeof en;

const bundles: Record<Language, Bundle> = { en, pl };
export const LANGUAGES = Object.keys(bundles) as Language[];

type Leaves<T, P extends string = ""> = {
  [K in keyof T & string]: T[K] extends string ? `${P}${K}` : Leaves<T[K], `${P}${K}.`>;
}[keyof T & string];

/** Dotted path of a text in the locale files, e.g. "page.refresh". */
export type Key = Leaves<Bundle>;
export type Vars = Record<string, string | number>;

function supported(code: string | null | undefined): Language | undefined {
  const base = code?.toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.find((language) => language === base);
}

/** Wealthfolio's language if the addon has it, otherwise English. */
export function pickLanguage(host: string | null | undefined): Language {
  return supported(host) ?? "en";
}

// The addon sandbox sets <html lang> to the host language before addon code runs.
const documentLanguage = () => (typeof document !== "undefined" ? document.documentElement.lang : undefined);

let current: Language = pickLanguage(documentLanguage());

export const language = (): Language => current;

function lookup(bundle: unknown, key: string): string | undefined {
  let node = bundle;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" ? node : undefined;
}

/** Text in the given language with `{{name}}` placeholders filled in; falls back to English. */
export function translate(lang: Language, key: Key, vars?: Vars): string {
  const text = lookup(bundles[lang], key) ?? lookup(bundles.en, key) ?? key;
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) =>
    vars && name in vars ? String(vars[name]) : match,
  );
}

export const t = (key: Key, vars?: Vars): string => translate(current, key, vars);

/** For components: re-renders on host language changes and returns `t` for the current language. */
export function useI18n() {
  let host: string | undefined;
  try {
    host = useAddonTranslation().language;
  } catch {
    // Outside the Wealthfolio sandbox (e.g. a dev preview) there is no host language.
    host = documentLanguage();
  }
  current = pickLanguage(host);
  return { t, language: current };
}

// Formatting --------------------------------------------------------------------------------------

const locale = () => (current === "pl" ? "pl-PL" : "en-US");

export function formatNumber(value: number, fractionDigits?: number): string {
  return value.toLocaleString(locale(), {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits ?? 6,
  });
}

export function formatMoney(value: number, currency: string): string {
  try {
    return value.toLocaleString(locale(), { style: "currency", currency });
  } catch {
    return `${formatNumber(value, 2)} ${currency}`;
  }
}

/** Formats a calendar day "YYYY-MM-DD" without shifting it through a time zone. */
export function formatDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return new Date(y, m - 1, d).toLocaleDateString(locale());
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString(locale());
}
