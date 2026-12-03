import { describe, expect, it } from "vitest";
import { addDays, deliveryUpdate, warrantyClauses, WARRANTY_DAYS } from "./warranty";

describe("addDays", () => {
  it("suma días cruzando mes y año", () => {
    expect(addDays("2026-12-03", 60)).toBe("2027-02-01");
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("deliveryUpdate", () => {
  it("sin datos: entrega hoy y garantía de 60 días", () => {
    expect(WARRANTY_DAYS).toBe(60);
    expect(deliveryUpdate({ delivered_at: null, warranty_until: null }, "2026-12-03")).toEqual({
      delivered_at: "2026-12-03",
      warranty_until: "2027-02-01",
      unlock_code: null,
    });
  });
  it("respeta la entrega y la garantía cargadas a mano", () => {
    expect(deliveryUpdate({ delivered_at: "2026-11-30", warranty_until: null }, "2026-12-03")).toEqual({
      delivered_at: "2026-11-30",
      warranty_until: "2027-01-29",
      unlock_code: null,
    });
    expect(deliveryUpdate({ delivered_at: null, warranty_until: "2027-06-01" }, "2026-12-03").warranty_until).toBe(
      "2027-06-01",
    );
  });
});

describe("warrantyClauses", () => {
  const nonOriginal = /no original/i;
  it("la cláusula de pieza no original solo con repuesto alternativo", () => {
    expect(warrantyClauses("alternative").excludes.some((c) => nonOriginal.test(c))).toBe(true);
    expect(warrantyClauses("original").excludes.some((c) => nonOriginal.test(c))).toBe(false);
    expect(warrantyClauses(null).excludes.some((c) => nonOriginal.test(c))).toBe(false);
  });
  it("siempre tiene qué cubre, qué no y condiciones", () => {
    const c = warrantyClauses("original");
    expect(c.covers.length).toBeGreaterThan(0);
    expect(c.excludes.some((x) => /líquido/i.test(x))).toBe(true);
    expect(c.conditions.some((x) => /número de trabajo/i.test(x))).toBe(true);
  });
});
