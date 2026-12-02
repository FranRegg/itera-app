import { describe, expect, it } from "vitest";
import { buildArticleStats, priceAlerts, type MovementInput } from "./article-stats";

const articles = [
  { id: "a1", name: "Batería iPhone 11", stock_actual: 2 },
  { id: "a2", name: "Módulo iPhone 13", stock_actual: 1 },
  { id: "a3", name: "Pin de carga", stock_actual: 4 },
];

function purchase(
  article_id: string,
  movement_date: string,
  quantity: number,
  unit_price: number,
  currency: "ARS" | "USD",
  unit_price_usd: number
): MovementInput {
  return { article_id, type: "purchase", quantity_delta: quantity, unit_price, currency, unit_price_usd, movement_date };
}

const movements: MovementInput[] = [
  purchase("a1", "2025-06-01", 3, 8, "USD", 8),
  purchase("a1", "2026-03-01", 5, 10, "USD", 10),
  purchase("a1", "2026-10-01", 5, 12, "USD", 12),
  {
    article_id: "a1",
    type: "job_consumption",
    quantity_delta: -1,
    unit_price: null,
    currency: null,
    unit_price_usd: null,
    movement_date: "2026-11-20",
  },
  purchase("a2", "2026-05-01", 1, 50000, "ARS", 40),
  purchase("a2", "2026-11-01", 1, 45, "USD", 45),
];

describe("buildArticleStats", () => {
  const stats = buildArticleStats(articles, movements, "2026-12-02");

  it("resume las compras del último año y los dos últimos precios", () => {
    expect(stats.find((s) => s.id === "a1")).toEqual({
      id: "a1",
      name: "Batería iPhone 11",
      stock: 2,
      purchases12m: 2,
      unitsBought12m: 10,
      lastPrice: { amount: 12, currency: "USD", usd: 12, date: "2026-10-01" },
      previousPrice: { amount: 10, currency: "USD", usd: 10, date: "2026-03-01" },
      consumed90d: 1,
      consumed365d: 1,
    });
  });

  it("un artículo sin movimientos queda en cero y sin precios", () => {
    expect(stats.find((s) => s.id === "a3")).toMatchObject({
      purchases12m: 0,
      unitsBought12m: 0,
      lastPrice: null,
      previousPrice: null,
      consumed90d: 0,
      consumed365d: 0,
    });
  });

  it("una devolución por trabajo borrado descuenta el consumo", () => {
    const withReturn = buildArticleStats(
      articles,
      [
        { article_id: "a3", type: "job_consumption", quantity_delta: -2, unit_price: null, currency: null, unit_price_usd: null, movement_date: "2026-11-01" },
        { article_id: "a3", type: "return", quantity_delta: 1, unit_price: null, currency: null, unit_price_usd: null, movement_date: "2026-11-02" },
      ],
      "2026-12-02"
    );
    expect(withReturn.find((s) => s.id === "a3")?.consumed90d).toBe(1);
  });
});

describe("priceAlerts", () => {
  const stats = buildArticleStats(articles, movements, "2026-12-02");

  it("avisa subas: misma moneda directo, monedas distintas en USD", () => {
    expect(priceAlerts(stats)).toEqual([
      {
        articleId: "a1",
        name: "Batería iPhone 11",
        previous: { amount: 10, currency: "USD" },
        last: { amount: 12, currency: "USD" },
        changePct: 20,
      },
      {
        articleId: "a2",
        name: "Módulo iPhone 13",
        previous: { amount: 50000, currency: "ARS" },
        last: { amount: 45, currency: "USD" },
        changePct: 12.5,
      },
    ]);
  });

  it("ignora las bajas de precio", () => {
    const down = buildArticleStats(
      articles,
      [purchase("a1", "2026-01-01", 1, 12, "USD", 12), purchase("a1", "2026-02-01", 1, 10, "USD", 10)],
      "2026-12-02"
    );
    expect(priceAlerts(down)).toEqual([]);
  });
});
