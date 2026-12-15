import { describe, expect, it } from "vitest";
import { Bond, type SeriesTerms } from "../bond";
import { JANUARY_FIRST_READING, mergeGusCpi, monthKey, percentToBp } from "../cpi";
import reference from "./fixtures/reference.json";

const gus = reference.cpi as Record<string, number>;
/** Same order as CpiSource.lookup: first January readings, then the GUS file. */
const lookup = (year: number, month: number) => {
  const key = monthKey(year, month);
  return JANUARY_FIRST_READING[key] ?? gus[key];
};

/**
 * Rates of every interest period as published by the Ministry of Finance ("Dane dotyczące obligacji
 * detalicznych"), in basis points. All of these series have periods starting in March, whose rate
 * comes from the January CPI that GUS later revises.
 */
const MF_RATES: Record<string, { first: string; margin: string; rates: number[] }> = {
  EDO0326: { first: "2.50", margin: "1.50", rates: [250, 330, 340, 240, 590, 420, 1070, 1870, 540, 680] },
  EDO0332: { first: "2.20", margin: "1.25", rates: [220, 1845, 515, 655, 345] },
  EDO0333: { first: "7.25", margin: "1.25", rates: [725, 515, 655, 345] },
  COI0326: { first: "1.80", margin: "1.00", rates: [180, 1820, 490, 630] },
  COI0327: { first: "7.00", margin: "1.00", rates: [700, 490, 630, 320] },
  ROS0329: { first: "7.20", margin: "1.50", rates: [720, 540, 680, 370] },
  ROD0335: { first: "7.50", margin: "1.75", rates: [750, 565, 705, 395] },
};

describe("rates of periods starting in March", () => {
  for (const [series, mf] of Object.entries(MF_RATES)) {
    it(`${series} matches the Ministry of Finance`, () => {
      const terms: SeriesTerms = { firstBp: percentToBp(mf.first)!, marginBp: percentToBp(mf.margin)! };
      // Any day in the sale month gives the same rates; the 15th keeps every period in March.
      const sale = { month: series.slice(3, 5), year: 2000 + Number(series.slice(5)) };
      const years = { EDO: 10, COI: 4, ROS: 6, ROD: 12 }[series.slice(0, 3) as "EDO"];
      const bond = new Bond(series, `${sale.year - years}-${sale.month}-15`, terms, lookup);
      expect(mf.rates.map((_, i) => bond.rateBp(i + 1))).toEqual(mf.rates);
    });
  }
});

describe("mergeGusCpi", () => {
  it("takes new months and revisions of other months", () => {
    expect(mergeGusCpi({ "2026-09": 290 }, { "2026-09": 280, "2026-10": 350 })).toEqual({
      "2026-09": 280,
      "2026-10": 350,
    });
  });

  it("keeps the January value seen first", () => {
    expect(mergeGusCpi({ "2027-01": 260 }, { "2027-01": 240, "2027-02": 250 })).toEqual({
      "2027-01": 260,
      "2027-02": 250,
    });
  });

  it("takes January when it was not cached yet", () => {
    expect(mergeGusCpi({}, { "2027-01": 240 })).toEqual({ "2027-01": 240 });
  });
});
