import type { Quote } from "@wealthfolio/addon-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AssetSettings } from "../store";
import { runSync, type Api } from "../sync";

interface FakeHolding {
  account?: string;
  name?: string;
  symbol?: string;
  currency?: string;
  /** Acquisition days returned by getHolding; null for an account not tracked by transactions. */
  lots: string[] | null;
}

function fakeApi(holdings: FakeHolding[], own?: AssetSettings) {
  const written: Quote[] = [];
  const store = new Map<string, string>([
    ["settings", JSON.stringify({ assets: own ? { bond: own } : {} })],
    ["gus-cpi", JSON.stringify({ fetchedAt: new Date().toISOString(), data: {} })],
  ]);
  const accountOf = (h: FakeHolding) => h.account ?? "a";
  // Like the host: getHoldings has an openDate but no lots, only getHolding returns lots.
  const toHolding = (h: FakeHolding) => ({
    quantity: 10,
    localCurrency: h.currency ?? "PLN",
    openDate: "2026-03-01T00:00:00Z",
    lots: null as unknown,
    instrument: {
      id: "bond",
      symbol: h.symbol ?? "EDO0336",
      name: h.name ?? "EDO0336",
      currency: h.currency ?? "PLN",
    },
  });
  const api = {
    accounts: {
      getAll: async () =>
        [...new Set(holdings.map(accountOf))].map((id) => ({ id, name: id, isActive: true, isArchived: false })),
    },
    portfolio: {
      getHoldings: async (id: string) => holdings.filter((h) => accountOf(h) === id).map(toHolding),
      getHolding: async (id: string) => {
        const h = holdings.find((item) => accountOf(item) === id)!;
        return { ...toHolding(h), lots: h.lots?.map((day) => ({ acquisitionDate: `${day}T00:00:00Z` })) ?? null };
      },
    },
    assets: { getProfile: async () => ({ instrumentType: "BOND" }) },
    quotes: { getHistory: async () => [], update: async (_id: string, quote: Quote) => void written.push(quote) },
    storage: {
      get: async (key: string) => store.get(key) ?? null,
      set: async (key: string, value: string) => void store.set(key, value),
    },
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  } as unknown as Api;
  return { api, written };
}

async function run(holdings: FakeHolding[], own?: AssetSettings) {
  const { api, written } = fakeApi(holdings, own);
  const { positions, result } = await runSync(api);
  return { position: positions[0], result, written };
}

function expectSkipped({ position, result, written }: Awaited<ReturnType<typeof run>>) {
  expect(written).toEqual([]);
  expect(position.bond).toBeUndefined();
  expect(position.problem).toBeTruthy();
  expect(result.errors).toHaveLength(1);
}

describe("runSync", () => {
  beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-03-20T12:00:00Z") }));
  afterEach(() => void vi.useRealTimers());

  it("takes the purchase day from lots, not from openDate", async () => {
    const { position, result, written } = await run([{ lots: ["2026-03-16"] }]);
    expect(position).toMatchObject({ purchase: "2026-03-16", purchaseSource: "lots" });
    expect(written.map((q) => q.timestamp.slice(0, 10))).toEqual([
      "2026-03-16",
      "2026-03-17",
      "2026-03-18",
      "2026-03-19",
      "2026-03-20",
    ]);
    expect(written.every((q) => q.currency === "PLN")).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it("skips an asset bought on several days", async () => {
    expectSkipped(await run([{ lots: ["2026-03-05", "2026-03-16"] }]));
    expectSkipped(
      await run([
        { account: "a", lots: ["2026-03-05"] },
        { account: "b", lots: ["2026-03-16"] },
      ]),
    );
  });

  it("does not guess the purchase day without lots", async () => {
    expectSkipped(await run([{ lots: null }]));
    expectSkipped(
      await run([
        { account: "a", lots: ["2026-03-16"] },
        { account: "b", lots: null },
      ]),
    );
  });

  it("uses the day in the name or symbol without lots", async () => {
    expect((await run([{ name: "EDO0336 (2026-03-16)", lots: null }])).position).toMatchObject({
      purchase: "2026-03-16",
      purchaseSource: "name",
    });
    expect((await run([{ name: "", symbol: "EDO-160336", lots: null }])).position).toMatchObject({
      purchase: "2026-03-16",
      purchaseSource: "symbol",
    });
  });

  it("skips when partial lots disagree with the day in the name", async () => {
    const name = "EDO0336 (2026-03-16)";
    expectSkipped(
      await run([
        { account: "a", name, lots: ["2026-03-05"] },
        { account: "b", name, lots: null },
      ]),
    );
  });

  it("skips a purchase day outside the series until the user sets it", async () => {
    const skipped = await run([{ lots: ["2026-01-10"] }]);
    expectSkipped(skipped);
    expect(skipped.position.purchase).toBeUndefined(); // the field stays empty so the day can be confirmed

    const confirmed = await run([{ lots: ["2026-01-10"] }], { purchase: "2026-01-10" });
    expect(confirmed.written.length).toBeGreaterThan(0);
    expect(confirmed.position.warning).toBeTruthy();
  });

  it("skips assets that are not in PLN, even with a purchase day set", async () => {
    expectSkipped(await run([{ currency: "EUR", lots: ["2026-03-16"] }]));
    expectSkipped(await run([{ currency: "EUR", lots: ["2026-03-16"] }], { purchase: "2026-03-16" }));
  });

  it("does not report assets the user turned off", async () => {
    const { result, written } = await run([{ currency: "EUR", lots: ["2026-03-16"] }], { disabled: true });
    expect(written).toEqual([]);
    expect(result.errors).toEqual([]);
  });
});
