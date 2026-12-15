import { describe, expect, it } from "vitest";
import en from "../../locales/en.json";
import pl from "../../locales/pl.json";
import { pickLanguage, translate } from "../i18n";

function keys(bundle: object, prefix = ""): string[] {
  return Object.entries(bundle).flatMap(([key, value]) =>
    typeof value === "string" ? [prefix + key] : keys(value as object, `${prefix}${key}.`),
  );
}

const placeholders = (text: string) => [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort();

describe("locales", () => {
  it("Polish has exactly the English keys", () => {
    expect(keys(pl).sort()).toEqual(keys(en).sort());
  });

  it("Polish texts use the same placeholders as English", () => {
    for (const key of keys(en)) {
      const lookup = (bundle: object) => key.split(".").reduce<any>((node, part) => node[part], bundle) as string;
      expect(placeholders(lookup(pl)), key).toEqual(placeholders(lookup(en)));
    }
  });
});

describe("pickLanguage", () => {
  it("uses Wealthfolio's language when the addon has it", () => {
    expect(pickLanguage("pl")).toBe("pl");
    expect(pickLanguage("pl-PL")).toBe("pl");
    expect(pickLanguage("en")).toBe("en");
  });

  it("falls back to English", () => {
    expect(pickLanguage("de")).toBe("en");
    expect(pickLanguage(undefined)).toBe("en");
  });
});

describe("translate", () => {
  it("fills placeholders", () => {
    expect(translate("en", "addon.quotesSaved", { count: 3 })).toBe("Quotes saved: 3");
    expect(translate("pl", "addon.quotesSaved", { count: 3 })).toBe("Zapisano kursów: 3");
  });

  it("leaves unknown placeholders as they are", () => {
    expect(translate("en", "addon.quotesSaved")).toBe("Quotes saved: {{count}}");
  });
});
