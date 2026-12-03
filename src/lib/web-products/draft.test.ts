import { describe, expect, it } from "vitest";
import { categoryIdFor, configId, configLabel, draftConfigs, parseDraft, type ProductDraft } from "./draft";

const base = {
  name: "iPhone 18 Pro Max",
  family: "iphone",
  storages: ["256GB", "512 GB", "1 TB"],
  colors: ["Negro", "Plata", "Negro", ""],
  screens: [],
  rams: [],
  description: "Chip A20 Pro.\n\nCÁMARAS PRO — 48 MP.",
};

describe("parseDraft", () => {
  it("normaliza almacenamientos y saca duplicados y vacíos", () => {
    const d = parseDraft(base);
    expect(d.storages).toEqual(["256GB", "512GB", "1TB"]);
    expect(d.colors).toEqual(["Negro", "Plata"]);
    expect(d.family).toBe("iphone");
  });
  it("pantallas a pulgadas enteras y RAM a número", () => {
    const d = parseDraft({ ...base, family: "ipad", screens: ['11"', "13", "13 pulgadas"], rams: ["16 GB", "16"] });
    expect(d.screens).toEqual(["11", "13"]);
    expect(d.rams).toEqual(["16"]);
  });
  it("errores claros si falta lo básico", () => {
    expect(() => parseDraft({ ...base, colors: [] })).toThrow(/color/i);
    expect(() => parseDraft({ ...base, storages: ["mucho"] })).toThrow(/almacenamiento/i);
    expect(() => parseDraft({ ...base, family: "samsung" })).toThrow(/familia/i);
    expect(() => parseDraft({ ...base, name: " " })).toThrow(/nombre/i);
  });
});

describe("draftConfigs", () => {
  const d = (over: Partial<ProductDraft>): ProductDraft => ({ ...parseDraft(base), ...over });

  it("iPhone: una por almacenamiento", () => {
    expect(draftConfigs(d({})).map(configLabel)).toEqual(["256GB", "512GB", "1TB"]);
  });
  it("iPad: almacenamiento × pantalla, ordenado por pantalla", () => {
    const configs = draftConfigs(d({ family: "ipad", storages: ["256GB", "128GB"], screens: ["13", "11"] }));
    expect(configs.map(configLabel)).toEqual(['128GB · 11"', '256GB · 11"', '128GB · 13"', '256GB · 13"']);
  });
  it("MacBook con RAM", () => {
    const configs = draftConfigs(d({ family: "macbook", storages: ["512GB"], rams: ["24", "16"] }));
    expect(configs.map(configLabel)).toEqual(["512GB · 16GB RAM", "512GB · 24GB RAM"]);
    expect(configId(configs[0])).toBe("512GB||16");
  });
});

describe("categoryIdFor", () => {
  it("categorías de la web", () => {
    expect(categoryIdFor("iphone")).toBe(21);
    expect(categoryIdFor("ipad")).toBe(38);
    expect(categoryIdFor("macbook")).toBe(35);
  });
});
