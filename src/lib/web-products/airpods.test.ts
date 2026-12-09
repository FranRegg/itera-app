import { describe, expect, it } from "vitest";
import { categoryIdFor, configId, configLabel, draftConfigs, isSimpleDraft, parseDraft } from "./draft";
import { buildNewProduct, buildVariations, type NewProductInput } from "./payload";
import { suggestPrices } from "./suggest";

const airpodsRaw = {
  name: "AirPods Pro 3",
  family: "airpods",
  storages: [],
  colors: ["Blanco"],
  screens: [],
  rams: [],
  description: "Cancelación activa de ruido.",
};

describe("borrador de AirPods", () => {
  it("se acepta sin almacenamiento ni colores (no tiene variantes)", () => {
    const d = parseDraft({ ...airpodsRaw, colors: [] });
    expect(d).toMatchObject({ family: "airpods", storages: [], colors: [], screens: [], rams: [] });
    expect(isSimpleDraft(d)).toBe(true);
  });
  it("descarta almacenamientos y colores aunque la IA los mande", () => {
    const d = parseDraft({ ...airpodsRaw, storages: ["128GB"] });
    expect(d.storages).toEqual([]);
    expect(d.colors).toEqual([]);
  });
  it("tiene una sola configuración: el precio del producto", () => {
    const configs = draftConfigs(parseDraft(airpodsRaw));
    expect(configs).toHaveLength(1);
    expect(configLabel(configs[0])).toBe("Precio único");
  });
  it("va a la categoría Auriculares", () => {
    expect(categoryIdFor("airpods")).toBe(28);
  });
  it("un iPhone sigue siendo con variantes", () => {
    expect(isSimpleDraft(parseDraft({ ...airpodsRaw, name: "iPhone 18", family: "iphone", storages: ["256GB"] }))).toBe(false);
  });
});

describe("producto simple en WooCommerce", () => {
  const draft = parseDraft(airpodsRaw);
  const id = configId(draftConfigs(draft)[0]);
  const input: NewProductInput = {
    draft,
    prices: { [id]: 300 },
    photos: [{ url: "https://x/1.webp", color: "" }],
    status: "publish",
  };

  it("se crea simple, con su precio, en Auriculares y como Nuevo y Original", () => {
    expect(buildNewProduct(input)).toEqual({
      type: "simple",
      name: "AirPods Pro 3",
      status: "publish",
      regular_price: "300",
      description: "<p>Cancelación activa de ruido.</p>",
      categories: [{ id: 28 }],
      images: [{ src: "https://x/1.webp" }],
      attributes: [{ id: 3, variation: false, visible: true, options: ["Nuevo", "Original"] }],
    });
  });
  it("sin precio no manda regular_price", () => {
    expect(buildNewProduct({ ...input, prices: { [id]: null } })).not.toHaveProperty("regular_price");
  });
  it("no tiene variantes", () => {
    expect(buildVariations(input, new Map())).toEqual([]);
  });
  it("el precio sugerido sale de la competencia", () => {
    const s = suggestPrices(draft, [
      { store: "hutec", key: "airpods|pro 3|0", screen: null, ram_gb: null, name: "AirPods Pro 3", price_usd: 280 },
    ]);
    expect(s[id].lowest).toBe(280);
  });
});
