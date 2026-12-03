import { describe, expect, it } from "vitest";
import { buildNewProduct, buildVariations, descriptionHtml, type NewProductInput } from "./payload";
import { parseDraft } from "./draft";

const iphone: NewProductInput = {
  draft: parseDraft({
    name: "iPhone 18 Pro Max",
    family: "iphone",
    storages: ["256GB", "512GB"],
    colors: ["Negro", "Plata", "Naranja"],
    screens: [],
    rams: [],
    description: "Chip A20 Pro.\n\nCÁMARAS — 48 MP <Pro>.",
  }),
  prices: { "256GB||": 1500, "512GB||": null },
  photos: [
    { url: "https://x/1.webp", color: "Plata" },
    { url: "https://x/2.webp", color: "Negro" },
    { url: "https://x/3.webp", color: "Plata" },
  ],
  status: "draft",
};

describe("buildNewProduct", () => {
  const p = buildNewProduct(iphone);
  it("producto variable en su categoría, con fotos en orden", () => {
    expect(p).toMatchObject({ type: "variable", name: "iPhone 18 Pro Max", status: "draft", categories: [{ id: 21 }] });
    expect(p.images).toEqual([{ src: "https://x/1.webp" }, { src: "https://x/2.webp" }, { src: "https://x/3.webp" }]);
  });
  it("atributos globales; sin Display ni RAM en iPhone", () => {
    expect(p.attributes).toEqual([
      { id: 1, variation: true, visible: true, options: ["256GB", "512GB"] },
      { id: 4, variation: true, visible: true, options: ["Negro", "Plata", "Naranja"] },
      { id: 3, variation: false, visible: true, options: ["Nuevo"] },
    ]);
  });
  it("iPad: Display como atributo local de variación", () => {
    const ipad = buildNewProduct({
      ...iphone,
      draft: { ...iphone.draft, family: "ipad", screens: ["11", "13"] },
    });
    expect(ipad.categories).toEqual([{ id: 38 }]);
    expect(ipad.attributes).toContainEqual({ name: "Display", variation: true, visible: true, options: ['11"', '13"'] });
  });
});

describe("buildVariations", () => {
  const images = new Map([
    ["https://x/1.webp", 501],
    ["https://x/2.webp", 502],
    ["https://x/3.webp", 503],
  ]);
  const vars = buildVariations(iphone, images);

  it("una por configuración × color", () => {
    expect(vars).toHaveLength(6);
  });
  it("precio en USD como texto; sin precio si no hay", () => {
    const negro256 = vars.find((v) => v.attributes.some((a) => a.option === "256GB") && v.attributes.some((a) => a.option === "Negro"))!;
    expect(negro256).toMatchObject({ regular_price: "1500", stock_status: "instock", image: { id: 502 } });
    expect(negro256.attributes).toEqual([
      { id: 1, option: "256GB" },
      { id: 4, option: "Negro" },
    ]);
    const any512 = vars.find((v) => v.attributes.some((a) => a.option === "512GB"))!;
    expect(any512.regular_price).toBeUndefined();
  });
  it("la foto de la variante es la primera de su color; sin foto si no hay", () => {
    expect(vars.find((v) => v.attributes.some((a) => a.option === "Plata"))?.image).toEqual({ id: 501 });
    expect(vars.find((v) => v.attributes.some((a) => a.option === "Naranja"))?.image).toBeUndefined();
  });
  it("iPad: incluye Display", () => {
    const ipad: NewProductInput = { ...iphone, draft: { ...iphone.draft, family: "ipad", screens: ["11"] }, prices: { "256GB|11|": 900 } };
    const v = buildVariations(ipad, images)[0];
    expect(v.attributes).toContainEqual({ name: "Display", option: '11"' });
    expect(v.regular_price).toBe("900");
  });
});

describe("descriptionHtml", () => {
  it("un <p> por párrafo y escapa HTML", () => {
    expect(descriptionHtml(iphone.draft.description)).toBe("<p>Chip A20 Pro.</p>\n<p>CÁMARAS — 48 MP &lt;Pro&gt;.</p>");
  });
});
