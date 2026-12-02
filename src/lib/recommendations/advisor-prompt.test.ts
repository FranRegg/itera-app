import { describe, expect, it } from "vitest";
import { buildAdvisorPrompt, parseAdvisorResponse } from "./advisor-prompt";

describe("buildAdvisorPrompt", () => {
  it("incluye artículos, trabajos, presupuesto y cotización", () => {
    const prompt = buildAdvisorPrompt({
      today: "2026-12-02",
      budgetArs: 450000,
      dolarVenta: 1200,
      articles: [
        {
          id: "a1",
          name: "Batería iPhone 11",
          stock: 2,
          purchases12m: 2,
          unitsBought12m: 10,
          lastPrice: { amount: 12, currency: "USD", usd: 12, date: "2026-10-01" },
          previousPrice: null,
          consumed90d: 1,
          consumed365d: 1,
          storePrice: { amount: 31600, currency: "ARS" },
        },
      ],
      jobs: [{ date: "2026-11-30", description: "Cambio de batería iPhone 11" }],
    });
    expect(prompt).toContain('"id":"a1"');
    expect(prompt).toContain("2026-11-30: Cambio de batería iPhone 11");
    expect(prompt).toContain("450000");
    expect(prompt).toContain("1200");
    expect(prompt).toContain('"precio_tienda":"ARS 31600"');
  });
});

describe("parseAdvisorResponse", () => {
  it("acepta una respuesta válida y completa listas faltantes", () => {
    expect(
      parseAdvisorResponse(
        JSON.stringify({
          summary: "Ok",
          items: [{ article_id: "a1", quantity: 3, priority: "urgente", reason: "r" }],
        })
      )
    ).toEqual({
      summary: "Ok",
      items: [{ article_id: "a1", quantity: 3, priority: "urgente", reason: "r" }],
      missing: [],
    });
  });

  it("rechaza una prioridad desconocida", () => {
    expect(() =>
      parseAdvisorResponse(
        JSON.stringify({ summary: "", items: [{ article_id: "a1", quantity: 1, priority: "ya", reason: "" }] })
      )
    ).toThrow();
  });
});
