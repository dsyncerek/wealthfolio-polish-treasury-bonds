import { PRODUCTS, parseSeries, seriesFor, seriesSaleMonth, type ProductCode } from "./bond";
import { daysInMonth, makeDay, parseDay, type Day } from "./dates";

/**
 * Guesses the series of a bond from its name or symbol. Recognised forms (case-insensitive, any
 * separator): "EDO0336" / "EDO-0336" (type + maturity month and year) and "EDO-160336"
 * (type + purchase day + maturity month and year).
 */
export function detectSeries(...texts: (string | null | undefined)[]): { series: string; day?: number } | null {
  for (const text of texts) {
    if (!text) continue;
    const upper = text.toUpperCase();
    const re = /(?:^|[^A-Z])(EDO|COI|ROS|ROD|TOS)[\s_-]?(\d{6}|\d{4})(?!\d)/g;
    for (let match = re.exec(upper); match; match = re.exec(upper)) {
      const digits = match[2];
      const series = `${match[1]}${digits.slice(-4)}`;
      if (!parseSeries(series)) continue;
      if (digits.length === 6) {
        const day = Number(digits.slice(0, 2));
        if (day < 1 || day > 31) continue;
        return { series, day };
      }
      return { series };
    }
  }
  return null;
}

/** Finds an ISO date written in the name, e.g. "EDO0336 (zakup 2026-03-16)". */
export function detectDateInText(text: string | null | undefined): Day | null {
  const match = /(\d{4})-(\d{2})-(\d{2})/.exec(text ?? "");
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return makeDay(y, m, d);
}

/**
 * Purchase day implied by the series and a day of month: the series is sold in its maturity month,
 * `years` before maturity.
 */
export function purchaseFromSeriesDay(series: string, day: number): Day | null {
  const sale = seriesSaleMonth(series);
  if (!sale || day > daysInMonth(sale.year, sale.month)) return null;
  return makeDay(sale.year, sale.month, day);
}

/**
 * Checks that a purchase day fits the series. Bonds are sold during the series month; bonds bought
 * by conversion (zamiana) can be bought in the last days of the month before.
 */
export function purchaseMatchesSeries(series: string, purchase: Day): boolean {
  const parsed = parseSeries(series);
  if (!parsed) return false;
  return (
    seriesFor(parsed.product, purchase) === series || seriesFor(parsed.product, nextMonthStart(purchase)) === series
  );
}

function nextMonthStart(day: Day): Day {
  const { y, m } = parseDay(day);
  return m === 12 ? makeDay(y + 1, 1, 1) : makeDay(y, m + 1, 1);
}

export function isProductCode(code: string): code is ProductCode {
  return code in PRODUCTS;
}
