import { describe, expect, it } from "vitest";
import { categoryIdFor, configId, configLabel, draftConfigs, isSimpleDraft, parseDraft } from "./draft";
import { buildNewProduct, buildVariations } from "./payload";
import { suggestPrices } from "./suggest";

const raw = {
  name: "Samsung Galaxy S26 Ultra",
  family: "samsung",
  storages: ["256GB", "512 GB"],
  colors: ["Negro", "Violeta Cobalto"],
  screens: ["6.9", "6.7"],
  rams: ["12", "16"],
  description: "Snapdragon 8 Elite.",
};

describe("borrador de Samsung", () => {
  const d = parseDraft(raw);
  it("se acepta, con almacenamientos y colores como un iPhone", () => {
    expect(d).toMatchObject({ family: "samsung", storages: ["256GB", "512GB"], colors: ["Negro", "Violeta Cobalto"] });
    expect(isSimpleDraft(d)).toBe(false);
  });
  it("sin pantallas ni RAM como opciones (cada tamaño es otro modelo)", () => {
    expect(d.screens).toEqual([]);
    expect(d.rams).toEqual([]);
  });
  it("pide almacenamiento", () => {
    expect(() => parseDraft({ ...raw, storages: [] })).toThrow(/almacenamiento/);
  });
  it("va a la categoría Samsung", () => {
    expect(categoryIdFor("samsung")).toBe(39);
  });
  it("una configuración por almacenamiento", () => {
    expect(draftConfigs(d).map(configLabel)).toEqual(["256GB", "512GB"]);
  });
});

describe("Samsung en WooCommerce", () => {
  const draft = parseDraft(raw);
  const input = { draft, prices: { "256GB||": 1180, "512GB||": 1310 }, photos: [], status: "draft" as const };
  it("producto variable en Samsung, con variantes almacenamiento × color", () => {
    expect(buildNewProduct(input)).toMatchObject({ type: "variable", categories: [{ id: 39 }] });
    expect(buildVariations(input, new Map())).toHaveLength(4);
  });
  it("el precio sugerido sale de la competencia", () => {
    const s = suggestPrices(draft, [
      { store: "hutec", key: "samsung|s26 ultra|256", screen: null, ram_gb: 12, name: "Galaxy S26 Ultra", price_usd: 1050 },
    ]);
    expect(s[configId(draftConfigs(draft)[0])].lowest).toBe(1050);
  });
});
