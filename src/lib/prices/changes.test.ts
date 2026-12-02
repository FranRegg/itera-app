import { describe, expect, it } from "vitest";
import {
  cheapestByArticle,
  diffReading,
  isCheckDue,
  priceIncreases,
  wasSeenInLastCheck,
} from "./changes";

describe("diffReading", () => {
  it("producto nuevo, sin cambio y con cambio", () => {
    expect(diffReading(null, { price: 100, currency: "ARS" })).toEqual({ kind: "new" });
    expect(diffReading({ current_price: 100, currency: "ARS" }, { price: 100, currency: "ARS" })).toEqual({
      kind: "same",
    });
    expect(diffReading({ current_price: 100, currency: "ARS" }, { price: 120, currency: "ARS" })).toEqual({
      kind: "changed",
      previousPrice: 100,
    });
  });

  it("si cambia la moneda no hay precio anterior comparable", () => {
    expect(diffReading({ current_price: 100, currency: "ARS" }, { price: 20, currency: "USD" })).toEqual({
      kind: "changed",
      previousPrice: null,
    });
  });
});

describe("priceIncreases", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const base = { price_changed_at: "2026-12-09T10:00:00Z" };

  it("subas de los últimos 7 días, de mayor a menor porcentaje", () => {
    const result = priceIncreases(
      [
        { id: "a", current_price: 110, previous_price: 100, ...base },
        { id: "b", current_price: 150, previous_price: 100, ...base },
        { id: "c", current_price: 90, previous_price: 100, ...base },
        { id: "d", current_price: 200, previous_price: null, ...base },
        { id: "e", current_price: 200, previous_price: 100, price_changed_at: "2026-11-20T10:00:00Z" },
      ],
      now
    );
    expect(result.map((p) => [p.id, p.changePct])).toEqual([
      ["b", 50],
      ["a", 10],
    ]);
  });
});

describe("isCheckDue", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");

  it("sin links no hay nada que revisar", () => {
    expect(isCheckDue([], now)).toBe(false);
  });

  it("revisa si algún link nunca se revisó o tiene más de un día", () => {
    expect(isCheckDue(["2026-12-10T08:00:00Z", null], now)).toBe(true);
    expect(isCheckDue(["2026-12-09T11:00:00Z"], now)).toBe(true);
    expect(isCheckDue(["2026-12-10T08:00:00Z"], now)).toBe(false);
  });
});

describe("wasSeenInLastCheck", () => {
  it("compara la última vez que apareció con la última revisión", () => {
    expect(wasSeenInLastCheck("2026-12-10T08:00:00.000Z", "2026-12-10T08:00:00+00:00")).toBe(true);
    expect(wasSeenInLastCheck("2026-12-09T08:00:00Z", "2026-12-10T08:00:00Z")).toBe(false);
  });
});

describe("cheapestByArticle", () => {
  it("el más barato por artículo, prefiriendo pesos", () => {
    const result = cheapestByArticle([
      { article_id: "a1", current_price: 35000, currency: "ARS" },
      { article_id: "a1", current_price: 31600, currency: "ARS" },
      { article_id: "a1", current_price: 20, currency: "USD" },
      { article_id: "a2", current_price: 25, currency: "USD" },
      { article_id: null, current_price: 1, currency: "ARS" },
    ]);
    expect(Object.fromEntries(result)).toEqual({
      a1: { amount: 31600, currency: "ARS" },
      a2: { amount: 25, currency: "USD" },
    });
  });
});
