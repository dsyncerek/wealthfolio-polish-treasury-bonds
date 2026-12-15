import { describe, expect, it } from "vitest";
import { seriesFor } from "../bond";
import { percentToBp, parseGusCpiCsv } from "../cpi";
import { addYears, daysBetween } from "../dates";
import { detectDateInText, detectSeries, purchaseFromSeriesDay, purchaseMatchesSeries } from "../detect";

describe("detectSeries", () => {
  it.each([
    ["EDO0336", { series: "EDO0336" }],
    ["edo-0336", { series: "EDO0336" }],
    ["Obligacje COI 0330", { series: "COI0330" }],
    ["COI-240330", { series: "COI0330", day: 24 }],
    ["EDO_160336", { series: "EDO0336", day: 16 }],
    ["EDO0336 (zakup 2026-03-16)", { series: "EDO0336" }],
  ])("%s", (text, expected) => {
    expect(detectSeries(text)).toEqual(expected);
  });

  it("ignores other text", () => {
    expect(detectSeries("PKO BP", "PKOBP")).toBeNull();
    expect(detectSeries("EDO1336")).toBeNull();
    expect(detectSeries("XEDO0336")).toBeNull();
  });

  it("prefers the first text that matches", () => {
    expect(detectSeries("EDO0336 (zakup 2026-03-16)", "EDO-160336")).toEqual({ series: "EDO0336" });
    expect(detectSeries("Obligacja", "EDO-160336")).toEqual({ series: "EDO0336", day: 16 });
  });
});

describe("purchase dates", () => {
  it("reads an ISO date from the name", () => {
    expect(detectDateInText("EDO0336 (zakup 2026-03-16)")).toBe("2026-03-16");
    expect(detectDateInText("EDO0336 (zakup 2026-02-30)")).toBeNull();
  });

  it("derives the purchase day from series and day of month", () => {
    expect(purchaseFromSeriesDay("COI0330", 24)).toBe("2026-03-24");
    expect(purchaseFromSeriesDay("EDO0236", 30)).toBeNull();
  });

  it("checks the purchase month against the series", () => {
    expect(seriesFor("EDO", "2026-03-16")).toBe("EDO0336");
    expect(purchaseMatchesSeries("EDO0336", "2026-03-31")).toBe(true);
    expect(purchaseMatchesSeries("EDO0336", "2026-02-27")).toBe(true); // conversion in the month before
    expect(purchaseMatchesSeries("EDO0336", "2026-04-01")).toBe(false);
  });
});

describe("dates", () => {
  it("handles 29 February", () => {
    expect(addYears("2024-02-29", 1)).toBe("2025-02-28");
    expect(addYears("2024-02-29", 4)).toBe("2028-02-29");
    expect(daysBetween("2024-02-29", "2025-02-28")).toBe(365);
  });
});

describe("GUS CPI file", () => {
  it("parses y/y rows", () => {
    const csv = [
      "Nazwa;Jednostka;Sposób prezentacji;Rok;Miesiąc;Wartość;Flaga",
      "Wskaźnik cen;Polska;Analogiczny miesiąc poprzedniego roku = 100;2025;3;104,9;;;",
      "Wskaźnik cen;Polska;Poprzedni miesiąc = 100;2025;3;100,2;;;",
      "Wskaźnik cen;Polska;Analogiczny miesiąc poprzedniego roku = 100;2025;4;;;;",
      "Wskaźnik cen;Polska;Analogiczny miesi�c poprzedniego roku = 100;2015;6;99,2;;;",
    ].join("\r\n");
    expect(parseGusCpiCsv(csv)).toEqual({ "2025-03": 490, "2015-06": -80 });
  });

  it("parses percentages", () => {
    expect(percentToBp("4,9")).toBe(490);
    expect(percentToBp(" 5.60% ")).toBe(560);
    expect(percentToBp("abc")).toBeNull();
  });
});
