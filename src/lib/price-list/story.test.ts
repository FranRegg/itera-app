import { describe, expect, it } from "vitest";
import { parseStoryPage, STORY_DEFAULTS, storyPages } from "./story";

describe("STORY_DEFAULTS", () => {
  it("solo los sellados llevan la garantía oficial", () => {
    expect(STORY_DEFAULTS.new.warranty).toContain("Garantía Oficial Apple");
    expect(STORY_DEFAULTS.used.warranty).toBe("");
    expect(STORY_DEFAULTS.new.subtitle).toBe("Sellados");
  });
});

const item = (n: number) => ({
  model: `iPhone ${n}`,
  storage: "128GB",
  battery: 87,
  color: "Negro",
  priceUsd: 1220,
});

describe("storyPages", () => {
  it("arma páginas de 10 con precios formateados", () => {
    const pages = storyPages(Array.from({ length: 12 }, (_, i) => item(i + 1)), {
      dollar: 1500,
      rounding: 1000,
      title: "iPhones",
      subtitle: " Usados ",
      warranty: "1 Año de Garantía Oficial Apple",
      date: "03/12/2026",
    });
    expect(pages).toHaveLength(2);
    expect(pages[1]).toMatchObject({
      page: 2,
      pages: 2,
      title: "iPhones",
      subtitle: "Usados",
      warranty: "1 Año de Garantía Oficial Apple",
      date: "03/12/2026",
    });
    expect(pages[0].items[0]).toEqual({
      model: "iPhone 1",
      detail: "128GB · Batería 87% · Negro",
      usd: "US$ 1.220",
      ars: "$1.830.000",
    });
    expect(pages[1].items).toHaveLength(2);
  });
  it("sin dólar no muestra pesos", () => {
    const [page] = storyPages([item(2)], { dollar: null, rounding: 1000, title: "", subtitle: "", warranty: "", date: "" });
    expect(page.items[0].ars).toBeNull();
    expect(page.title).toBe("iPhones");
    expect(page.warranty).toBe("");
  });
});

describe("parseStoryPage", () => {
  it("recorta textos y limita filas", () => {
    const page = parseStoryPage({
      title: "x".repeat(200),
      date: "03/12/2026",
      page: 1,
      pages: 1,
      items: Array.from({ length: 20 }, () => ({
        model: "iPhone 13",
        detail: "128GB",
        usd: "US$ 330",
        ars: null,
      })),
    });
    expect(page?.title).toHaveLength(30);
    expect(page?.subtitle).toBe("");
    expect(page?.items).toHaveLength(12);
  });
  it("inválido → null", () => {
    expect(parseStoryPage(null)).toBeNull();
    expect(parseStoryPage({ items: [] })).toBeNull();
  });
});
