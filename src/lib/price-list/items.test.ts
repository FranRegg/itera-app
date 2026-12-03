import { describe, expect, it } from "vitest";
import { chunkStories, itemDetail, parsePriceList } from "./items";

const raw = {
  items: [
    { model: "iPhone 12", storage: "64GB", battery: "100%", color: "ROJO", notes: "", cost: "u$d230", featured: true },
    { model: "iPhone 13", storage: "128GB", battery: 76, color: "", notes: null, cost: 240, featured: false },
    { model: "iPhone 17", storage: "256 GB", battery: "100", color: "BLANCO", notes: "GARANTIA 10/2027", cost: "u$d930" },
    { model: "iPhone 17 Pro Max", storage: "256GB", battery: 99, color: "SILVER", cost: "u$d1.190" },
    { model: "iPhone 17 Pro Max INGRESANDO..", storage: "512GB", battery: 99, color: "SILVER", cost: null },
    { model: "", storage: "128GB", cost: 300 },
  ],
};

describe("parsePriceList", () => {
  const items = parsePriceList(raw);

  it("descarta filas sin precio o sin modelo", () => {
    expect(items.map((i) => i.model)).toEqual(["iPhone 12", "iPhone 13", "iPhone 17", "iPhone 17 Pro Max"]);
  });
  it("normaliza costo, almacenamiento, batería y color", () => {
    expect(items[0]).toMatchObject({ storage: "64GB", battery: 100, color: "Rojo", costUsd: 230, featured: true, notes: null });
    expect(items[1]).toMatchObject({ battery: 76, color: null, costUsd: 240, featured: false });
    expect(items[2]).toMatchObject({ storage: "256GB", notes: "GARANTIA 10/2027", costUsd: 930 });
    expect(items[3].costUsd).toBe(1190);
  });
  it("ids únicos", () => {
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });
  it("respuesta inválida → vacío", () => {
    expect(parsePriceList(null)).toEqual([]);
    expect(parsePriceList({ items: "x" })).toEqual([]);
  });
});

describe("itemDetail", () => {
  it("une almacenamiento, batería y color", () => {
    const [a, b] = parsePriceList(raw);
    expect(itemDetail(a)).toBe("64GB · Batería 100% · Rojo");
    expect(itemDetail(b)).toBe("128GB · Batería 76%");
  });
});

describe("chunkStories", () => {
  it("22 → 10, 10, 2", () => {
    const pages = chunkStories(Array.from({ length: 22 }, (_, i) => i));
    expect(pages.map((p) => p.length)).toEqual([10, 10, 2]);
  });
  it("vacío → sin páginas", () => {
    expect(chunkStories([])).toEqual([]);
  });
});
