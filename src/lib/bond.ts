import { addYears, daysBetween, makeDay, parseDay, type Day } from "./dates";

/**
 * Valuation of Polish retail treasury bonds (obligacje skarbowe), following the issue letters
 * (listy emisyjne):
 *  - interest accrues linearly within an annual interest period: N * r * a / ACT, where a is the
 *    number of days from the start of the period (inclusive) to day d (exclusive) and ACT is the
 *    number of days in the period; the result is rounded to the grosz (half up);
 *  - EDO, ROS, ROD and TOS capitalise interest every year (the base grows, rounded to the grosz);
 *  - COI pays interest every year as a coupon, so the value returns to 100 zł at each anniversary;
 *  - the first period has a fixed rate; later periods of inflation-linked bonds pay the CPI y/y
 *    announced by GUS in the month before the period starts (i.e. CPI for month start − 2),
 *    floored at 0, plus the series margin. TOS has a fixed rate for its whole life.
 *
 * Money is kept in grosze and rates in basis points (1 bp = 0.01%), so all arithmetic is exact.
 */

export type ProductCode = "EDO" | "COI" | "ROS" | "ROD" | "TOS";

export interface Product {
  years: number;
  capitalised: boolean;
  indexed: boolean;
}

export const PRODUCTS: Record<ProductCode, Product> = {
  EDO: { years: 10, capitalised: true, indexed: true },
  ROD: { years: 12, capitalised: true, indexed: true },
  ROS: { years: 6, capitalised: true, indexed: true },
  COI: { years: 4, capitalised: false, indexed: true },
  TOS: { years: 3, capitalised: true, indexed: false },
};

export const NOMINAL_GROSZE = 10_000;

export interface SeriesTerms {
  /** First-period rate in basis points (TOS: the fixed rate for all periods). */
  firstBp: number;
  /** Margin over CPI in basis points for periods 2+ (unused for TOS). */
  marginBp: number;
  /** Announced rates for given periods (1-based), in basis points; they take precedence. */
  ratesBp?: Record<number, number>;
}

/** CPI y/y in basis points above 100 (e.g. 4.9% → 490) for a month, or undefined when not published. */
export type CpiLookup = (year: number, month: number) => number | undefined;

export class MissingCpiError extends Error {
  constructor(
    readonly series: string,
    readonly year: number,
    readonly month: number,
    readonly period: number,
  ) {
    super(`${series}: no GUS CPI for ${String(month).padStart(2, "0")}.${year} (needed for interest period ${period})`);
    this.name = "MissingCpiError";
  }
}

/** round(num / den) with halves rounded up; num ≥ 0, den > 0, both safe integers. */
export function divRoundHalfUp(num: number, den: number): number {
  return Math.floor((2 * num + den) / (2 * den));
}

export function parseSeries(series: string): { product: ProductCode; month: number; year: number } | null {
  const match = /^(EDO|COI|ROS|ROD|TOS)(\d{2})(\d{2})$/.exec(series);
  if (!match) return null;
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { product: match[1] as ProductCode, month, year: 2000 + Number(match[3]) };
}

export interface Coupon {
  /** Payment day (anniversary of the purchase). */
  day: Day;
  /** Gross coupon per bond in grosze. */
  grosze: number;
  /** Interest period the coupon is for (1-based). */
  period: number;
}

export class Bond {
  readonly product: ProductCode;
  readonly terms: Product;
  readonly maturity: Day;
  private readonly rateCache = new Map<number, number>();

  constructor(
    readonly series: string,
    readonly purchase: Day,
    private readonly seriesTerms: SeriesTerms,
    private readonly cpi: CpiLookup,
  ) {
    const parsed = parseSeries(series);
    if (!parsed) throw new Error(`Unknown bond series: ${series}`);
    this.product = parsed.product;
    this.terms = PRODUCTS[parsed.product];
    this.maturity = addYears(purchase, this.terms.years);
  }

  /** First day of interest period k (1-based). */
  periodStart(k: number): Day {
    return addYears(this.purchase, k - 1);
  }

  /** Month whose CPI sets the rate of period k (the month two months before the period starts). */
  cpiMonth(k: number): { year: number; month: number } {
    const { y, m } = parseDay(this.periodStart(k));
    return m > 2 ? { year: y, month: m - 2 } : { year: y - 1, month: m + 10 };
  }

  /** Rate of interest period k in basis points. Throws MissingCpiError if CPI is not published yet. */
  rateBp(k: number): number {
    const cached = this.rateCache.get(k);
    if (cached !== undefined) return cached;
    let bp: number;
    const announced = this.seriesTerms.ratesBp?.[k];
    if (announced !== undefined) {
      bp = announced;
    } else if (k === 1 || !this.terms.indexed) {
      bp = this.seriesTerms.firstBp;
    } else {
      const { year, month } = this.cpiMonth(k);
      const inflation = this.cpi(year, month);
      if (inflation === undefined) throw new MissingCpiError(this.series, year, month, k);
      bp = Math.max(inflation, 0) + this.seriesTerms.marginBp;
    }
    this.rateCache.set(k, bp);
    return bp;
  }

  /** Whether the bond exists on day d (from purchase to the day before maturity). */
  isAlive(day: Day): boolean {
    return day >= this.purchase && day < this.maturity;
  }

  /** Value of one bond (100 zł nominal) with accrued interest on day d, in grosze. */
  priceGrosze(day: Day): number {
    if (!this.isAlive(day)) throw new RangeError(`${this.series}: ${day} is outside the bond's life`);
    let k = 1;
    let base = NOMINAL_GROSZE;
    while (this.periodStart(k + 1) <= day) {
      if (this.terms.capitalised) base = divRoundHalfUp(base * (10_000 + this.rateBp(k)), 10_000);
      k++;
    }
    const start = this.periodStart(k);
    const a = daysBetween(start, day);
    const act = daysBetween(start, this.periodStart(k + 1));
    return base + divRoundHalfUp(base * this.rateBp(k) * a, 10_000 * act);
  }

  price(day: Day): number {
    return this.priceGrosze(day) / 100;
  }

  /** COI coupons paid on days in (after, upTo]. Capitalised bonds pay nothing before maturity. */
  coupons(after: Day, upTo: Day): Coupon[] {
    if (this.terms.capitalised) return [];
    const out: Coupon[] = [];
    for (let k = 1; this.periodStart(k + 1) <= upTo && this.periodStart(k + 1) <= this.maturity; k++) {
      const day = this.periodStart(k + 1);
      if (day > after) out.push({ day, grosze: divRoundHalfUp(NOMINAL_GROSZE * this.rateBp(k), 10_000), period: k });
    }
    return out;
  }
}

/** Purchase month implied by the series (maturity month, `years` earlier). */
export function seriesSaleMonth(series: string): { year: number; month: number } | null {
  const parsed = parseSeries(series);
  if (!parsed) return null;
  return { year: parsed.year - PRODUCTS[parsed.product].years, month: parsed.month };
}

/** Series name for a product bought on a given day (TTT + maturity month + 2-digit year). */
export function seriesFor(product: ProductCode, purchase: Day): string {
  const { y, m } = parseDay(purchase);
  const maturityYear = y + PRODUCTS[product].years;
  return `${product}${makeDay(maturityYear, m, 1).slice(5, 7)}${String(maturityYear % 100).padStart(2, "0")}`;
}
