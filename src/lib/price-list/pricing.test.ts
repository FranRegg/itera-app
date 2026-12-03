import { describe, expect, it } from "vitest";
import { arsPrice, competitorForItem, suggestPrice } from "./pricing";

describe("suggestPrice", () => {
  it("10 por debajo de la competencia", () => {
    expect(suggestPrice(300, 340)).toBe(330);
  });
  it("tope de costo + 30", () => {
    expect(suggestPrice(300, 360)).toBe(330);
  });
  it("piso de costo + 20 aunque la competencia esté más barata", () => {
    expect(suggestPrice(300, 315)).toBe(320);
    expect(suggestPrice(300, 250)).toBe(320);
  });
  it("con competencia redondea a la decena hacia abajo (sin bajar del piso)", () => {
    expect(suggestPrice(300, 345)).toBe(330);
    expect(suggestPrice(1190, 1300)).toBe(1220);
    expect(suggestPrice(295, 330)).toBe(320);
    expect(suggestPrice(295, 324)).toBe(315);
  });
  it("sin competencia: costo + 25 redondeado a la decena más cercana", () => {
    expect(suggestPrice(300, null)).toBe(330);
    expect(suggestPrice(295, null)).toBe(320);
    expect(suggestPrice(290, null)).toBe(320);
  });
});

describe("arsPrice", () => {
  it("redondea hacia arriba al múltiplo", () => {
    expect(arsPrice(330, 1500, 1000)).toBe(495000);
    expect(arsPrice(330, 1520, 1000)).toBe(502000);
  });
});

describe("competitorForItem", () => {
  const offers = [
    { store: "rosario_norte" as const, key: "iphone|13|128", name: "iPhone 13 128 GB", price_usd: 350 },
    { store: "irosariocentro" as const, key: "iphone|13|128", name: "13", price_usd: 340 },
    { store: "hutec" as const, key: "iphone|13 pro max|128", name: "iPhone 13 Pro Max", price_usd: 310 },
  ];
  it("la más barata del mismo modelo y almacenamiento", () => {
    expect(competitorForItem({ model: "iPhone 13", storage: "128GB" }, offers)).toEqual({
      store: "irosariocentro",
      name: "13",
      priceUsd: 340,
    });
  });
  it("sin coincidencia, sin almacenamiento o no iPhone → null", () => {
    expect(competitorForItem({ model: "iPhone 13", storage: "256GB" }, offers)).toBeNull();
    expect(competitorForItem({ model: "iPhone 13", storage: null }, offers)).toBeNull();
    expect(competitorForItem({ model: "Samsung S23", storage: "128GB" }, offers)).toBeNull();
  });
});
