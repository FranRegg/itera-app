import { describe, expect, it } from "vitest";
import { computeAutoPrice, effectiveMargin, isRunDue, pricingDollar, roundUp } from "./auto-price";

describe("roundUp", () => {
  it("redondea hacia arriba al múltiplo", () => {
    expect(roundUp(33001, 1000)).toBe(34000);
    expect(roundUp(34000, 1000)).toBe(34000);
  });
});

describe("pricingDollar", () => {
  it("suma el ajuste al blue", () => {
    expect(pricingDollar(1710, 20)).toBe(1730);
  });
});

describe("effectiveMargin", () => {
  it("el del artículo gana sobre el de la categoría", () => {
    expect(effectiveMargin(30, 60)).toBe(30);
  });
  it("usa el de la categoría si el artículo no tiene", () => {
    expect(effectiveMargin(null, 60)).toBe(60);
  });
  it("null si ninguno tiene (precio manual)", () => {
    expect(effectiveMargin(null, null)).toBeNull();
  });
  it("0 es un margen válido", () => {
    expect(effectiveMargin(0, 60)).toBe(0);
  });
});

describe("computeAutoPrice", () => {
  const base = { marginPct: 60, dollar: 1730, rounding: 1000 };
  it("costo en USD: convierte, aplica margen y redondea", () => {
    // 20 × 1730 = 34600 × 1.6 = 55360 → 56000
    expect(computeAutoPrice({ ...base, costAmount: 20, costCurrency: "USD" })).toBe(56000);
  });
  it("costo en ARS: no convierte", () => {
    // 2707 × 1.6 = 4331.2 → 5000
    expect(computeAutoPrice({ ...base, costAmount: 2707, costCurrency: "ARS" })).toBe(5000);
  });
  it("null sin costo", () => {
    expect(computeAutoPrice({ ...base, costAmount: null, costCurrency: null })).toBeNull();
  });
});

describe("isRunDue", () => {
  it("corre si nunca corrió", () => {
    expect(isRunDue(null, "2026-12-03")).toBe(true);
  });
  it("no corre si ya corrió hoy (hora Argentina)", () => {
    // 2026-12-03 12:00 UTC = 09:00 en Argentina
    expect(isRunDue("2026-12-03T12:00:00Z", "2026-12-03")).toBe(false);
  });
  it("corre si la última fue ayer en Argentina aunque en UTC sea hoy", () => {
    // 2026-12-03 02:00 UTC = 2026-12-02 23:00 en Argentina
    expect(isRunDue("2026-12-03T02:00:00Z", "2026-12-03")).toBe(true);
  });
});
