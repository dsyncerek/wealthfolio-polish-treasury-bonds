import { describe, expect, it } from "vitest";
import { Bond, MissingCpiError, divRoundHalfUp, type SeriesTerms } from "../bond";
import { percentToBp } from "../cpi";
import { addDays } from "../dates";
import reference from "./fixtures/reference.json";

/**
 * reference.json holds day-by-day prices computed by an independent Python implementation that was
 * checked against prices stored in a real portfolio, for several products, leap days and month
 * ends, with the GUS CPI values they need. Those are the revised January values, so the EDO0326
 * case checks the arithmetic, not the rates; cpi.test.ts checks rates against the Ministry of Finance.
 */
interface ReferenceCase {
  series: string;
  purchase: string;
  maturity: string;
  priceGrosze: number[];
  coupons: [string, number, number][];
}

const cpi = reference.cpi as Record<string, number>;
const lookup = (year: number, month: number) => cpi[`${year}-${String(month).padStart(2, "0")}`];

function terms(series: string): SeriesTerms {
  const raw = (reference.series as Record<string, { first: string; margin: string }>)[series];
  return { firstBp: percentToBp(raw.first)!, marginBp: percentToBp(raw.margin)! };
}

describe("reference prices", () => {
  for (const c of reference.cases as ReferenceCase[]) {
    it(`${c.series} bought ${c.purchase}`, () => {
      const bond = new Bond(c.series, c.purchase, terms(c.series), lookup);
      expect(bond.maturity).toBe(c.maturity);
      const actual = c.priceGrosze.map((_, i) => bond.priceGrosze(addDays(c.purchase, i)));
      expect(actual).toEqual(c.priceGrosze);
      const coupons = bond.coupons(addDays(c.purchase, -1), "2026-12-15").map((x) => [x.day, x.grosze, x.period]);
      expect(coupons).toEqual(c.coupons);
    });
  }
});

describe("Bond", () => {
  const edo = () => new Bond("EDO0336", "2026-03-12", { firstBp: 560, marginBp: 200 }, () => 300);

  it("starts at nominal value and accrues in the first year", () => {
    const bond = edo();
    expect(bond.price("2026-03-12")).toBe(100);
    expect(bond.price("2026-12-14")).toBe(104.25);
  });

  it("capitalises yearly with CPI + margin", () => {
    const bond = edo();
    expect(bond.price("2027-03-12")).toBe(105.6);
    // year 2: 3.00% CPI + 2.00% margin on 105.60
    expect(bond.price("2028-03-12")).toBe(110.88);
  });

  it("resets COI to 100 and pays coupons", () => {
    const coi = new Bond("COI0330", "2026-03-24", { firstBp: 500, marginBp: 150 }, () => 300);
    expect(coi.price("2027-03-23")).toBe(104.99);
    expect(coi.price("2027-03-24")).toBe(100);
    expect(coi.coupons("2026-03-23", "2028-03-24").map((c) => [c.day, c.grosze])).toEqual([
      ["2027-03-24", 500],
      ["2028-03-24", 450],
    ]);
  });

  it("floors negative CPI at zero", () => {
    const bond = new Bond("EDO0336", "2026-03-12", { firstBp: 560, marginBp: 200 }, () => -150);
    expect(bond.rateBp(2)).toBe(200);
  });

  it("uses announced rates first", () => {
    const bond = new Bond("EDO0336", "2026-03-12", { firstBp: 560, marginBp: 200, ratesBp: { 2: 640 } }, () => 0);
    expect(bond.rateBp(2)).toBe(640);
  });

  it("reports missing CPI with the month needed", () => {
    const bond = new Bond("EDO0336", "2026-03-12", { firstBp: 560, marginBp: 200 }, () => undefined);
    expect(() => bond.price("2027-03-12")).toThrow(MissingCpiError);
    try {
      bond.price("2027-03-12");
    } catch (error) {
      expect(error).toMatchObject({ year: 2027, month: 1, period: 2 });
    }
  });

  it("is not priced outside its life", () => {
    const bond = edo();
    expect(() => bond.price("2026-03-11")).toThrow(RangeError);
    expect(() => bond.price("2036-03-12")).toThrow(RangeError);
    expect(bond.isAlive("2036-03-11")).toBe(true);
  });

  it("rounds halves up", () => {
    expect(divRoundHalfUp(5, 10)).toBe(1);
    expect(divRoundHalfUp(4, 10)).toBe(0);
    expect(divRoundHalfUp(15, 10)).toBe(2);
  });
});
