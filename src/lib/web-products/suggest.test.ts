import { describe, expect, it } from "vitest";
import { findDuplicate, suggestPrices } from "./suggest";
import { parseDraft } from "./draft";
import type { StoredOffer } from "../tech-prices/match";

const draft = parseDraft({
  name: "iPhone 18 Pro Max",
  family: "iphone",
  storages: ["256GB", "512GB", "1TB"],
  colors: ["Negro"],
  screens: [],
  rams: [],
  description: "",
});

const offer = (o: Partial<StoredOffer>): StoredOffer => ({
  store: "hutec",
  key: "iphone|18 pro max|256",
  screen: null,
  ram_gb: null,
  name: "iPhone 18 Pro Max",
  price_usd: 1840,
  ...o,
});

describe("suggestPrices", () => {
  const s = suggestPrices(draft, [
    offer({ store: "hutec", price_usd: 1840 }),
    offer({ store: "irosariocentro", price_usd: 1510, name: "18 Pro Max" }),
    offer({ store: "irosariocentro", key: "iphone|18 pro max|512", price_usd: 1900 }),
  ]);
  it("el más bajo por configuración, con el detalle por tienda", () => {
    expect(s["256GB||"].lowest).toBe(1510);
    expect(s["256GB||"].matches.hutec?.priceUsd).toBe(1840);
    expect(s["512GB||"].lowest).toBe(1900);
  });
  it("sin ofertas: null", () => {
    expect(s["1TB||"].lowest).toBeNull();
  });
  it("iPad: respeta la pantalla", () => {
    const ipad = parseDraft({ name: "iPad Air M4", family: "ipad", storages: ["128GB"], colors: ["Azul"], screens: ["11", "13"], rams: [], description: "" });
    const r = suggestPrices(ipad, [offer({ key: "ipad|air m4|128", screen: "11", price_usd: 850 })]);
    expect(r['128GB|11|'].lowest).toBe(850);
    expect(r['128GB|13|'].lowest).toBeNull();
  });
});

describe("findDuplicate", () => {
  const existing = [
    { id: 1001, name: "iphone 17 Pro Max", family: "iphone" as const },
    { id: 1032, name: "iPhone 17", family: "iphone" as const },
    { id: 1183, name: 'MacBook Air M5 13"', family: "macbook" as const },
  ];
  it("mismo modelo con otra escritura", () => {
    expect(findDuplicate({ ...draft, name: "iPhone 17 Pro Max" }, existing)).toEqual({ id: 1001, name: "iphone 17 Pro Max" });
  });
  it("modelos parecidos no son duplicados", () => {
    expect(findDuplicate({ ...draft, name: "iPhone 17 Pro" }, existing)).toBeNull();
    expect(findDuplicate(draft, existing)).toBeNull();
  });
  it("MacBook: distinta pantalla en el nombre no es duplicado", () => {
    const mac = { ...draft, family: "macbook" as const };
    expect(findDuplicate({ ...mac, name: 'MacBook Air M5 15"' }, existing)).toBeNull();
    expect(findDuplicate({ ...mac, name: "MacBook Air M5 13″" }, existing)?.id).toBe(1183);
  });
});
