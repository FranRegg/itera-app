import { describe, expect, it } from "vitest";
import { budgetArs, finalizeRecommendation } from "./finalize";
import type { ArticleStats } from "./types";

function stat(id: string, name: string, stock: number, lastPrice: ArticleStats["lastPrice"]): ArticleStats {
  return {
    id,
    name,
    stock,
    purchases12m: 0,
    unitsBought12m: 0,
    lastPrice,
    previousPrice: null,
    consumed90d: 0,
    consumed365d: 0,
  };
}

const stats = [
  stat("a1", "Batería iPhone 11", 2, { amount: 12, currency: "USD", usd: 12, date: "2026-10-01" }),
  stat("a2", "Módulo iPhone 13", 1, { amount: 50000, currency: "ARS", usd: 40, date: "2026-05-01" }),
  stat("a3", "Pin de carga", 4, null),
];

describe("budgetArs", () => {
  it("suma solo las cuentas en pesos", () => {
    expect(
      budgetArs([
        { currency: "ARS", balance: 100 },
        { currency: "ARS", balance: 200 },
        { currency: "USD", balance: 50 },
      ])
    ).toBe(300);
  });
});

describe("finalizeRecommendation", () => {
  const result = finalizeRecommendation({
    output: {
      summary: "Resumen",
      items: [
        { article_id: "a2", quantity: 2, priority: "conviene", reason: "r2" },
        { article_id: "a1", quantity: 3, priority: "urgente", reason: "r1" },
        { article_id: "zz", quantity: 1, priority: "urgente", reason: "no existe" },
        { article_id: "a1", quantity: 1, priority: "conviene", reason: "repetido" },
        { article_id: "a3", quantity: 0, priority: "conviene", reason: "cantidad 0" },
        { article_id: "a3", quantity: 1, priority: "puede_esperar", reason: "r3" },
      ],
      missing: [
        { description: "Pantalla Samsung A32", jobs_count: 6, reason: "6 trabajos" },
        { description: " ", jobs_count: 2, reason: "vacío" },
      ],
    },
    stats,
    budgetArs: 100000,
    dolarVenta: 1000,
    priceAlerts: [],
  });

  it("descarta artículos inexistentes, repetidos y cantidades inválidas", () => {
    expect(result.lines.map((l) => l.articleId)).toEqual(["a1", "a2", "a3"]);
    expect(result.discarded).toBe(3);
  });

  it("ordena por prioridad, calcula costos y corta por presupuesto", () => {
    expect(result.lines).toEqual([
      {
        articleId: "a1",
        name: "Batería iPhone 11",
        stock: 2,
        quantity: 3,
        priority: "urgente",
        reason: "r1",
        unitCost: { amount: 12, currency: "USD" },
        costArs: 36000,
        withinBudget: true,
        storePrice: null,
      },
      {
        articleId: "a2",
        name: "Módulo iPhone 13",
        stock: 1,
        quantity: 2,
        priority: "conviene",
        reason: "r2",
        unitCost: { amount: 50000, currency: "ARS" },
        costArs: 100000,
        withinBudget: false,
        storePrice: null,
      },
      {
        articleId: "a3",
        name: "Pin de carga",
        stock: 4,
        quantity: 1,
        priority: "puede_esperar",
        reason: "r3",
        unitCost: null,
        costArs: null,
        withinBudget: false,
        storePrice: null,
      },
    ]);
  });

  it("descarta faltantes sin descripción", () => {
    expect(result.missing).toEqual([{ description: "Pantalla Samsung A32", jobs_count: 6, reason: "6 trabajos" }]);
  });

  it("sin dólar venta, un costo en USD queda desconocido", () => {
    const noRate = finalizeRecommendation({
      output: { summary: "", items: [{ article_id: "a1", quantity: 1, priority: "urgente", reason: "" }], missing: [] },
      stats,
      budgetArs: 0,
      dolarVenta: null,
      priceAlerts: [],
    });
    expect(noRate.lines[0].costArs).toBeNull();
    expect(noRate.lines[0].withinBudget).toBe(true);
  });

  it("pasa el precio de tienda del artículo a la fila", () => {
    const withStore = finalizeRecommendation({
      output: { summary: "", items: [{ article_id: "a2", quantity: 1, priority: "urgente", reason: "" }], missing: [] },
      stats: [{ ...stats[1], storePrice: { amount: 52000, currency: "ARS" } }],
      budgetArs: 0,
      dolarVenta: null,
      priceAlerts: [],
    });
    expect(withStore.lines[0].storePrice).toEqual({ amount: 52000, currency: "ARS" });
  });
});
