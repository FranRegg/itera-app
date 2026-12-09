import { describe, expect, it } from "vitest";
import { configKey, normalizeModel } from "./normalize";
import { parseHutec, parseIRosarioCentro, parseRosarioNorte } from "./parsers";
import { groupVariations, simpleProductRow } from "./group";
import { matchOffers } from "./match";

describe("normalizeModel Samsung", () => {
  it("saca marca y Galaxy; '+' y 'Plus' son lo mismo", () => {
    expect(normalizeModel("samsung", "Samsung Galaxy S26 Ultra").model).toBe("s26 ultra");
    expect(normalizeModel("samsung", "Samsung Galaxy S26 +").model).toBe("s26 plus");
    expect(normalizeModel("samsung", "S26 +").model).toBe("s26 plus");
    expect(normalizeModel("samsung", "Galaxy S26 Plus").model).toBe("s26 plus");
    expect(normalizeModel("samsung", "S26 ULTRA").model).toBe("s26 ultra");
  });
  it("ignora el '5G' del nombre", () => {
    expect(normalizeModel("samsung", "Galaxy A57 5G").model).toBe("a57");
  });
});

describe("normalizeModel AirPods", () => {
  it("las distintas formas de decir cancelación de ruido quedan como 'anc'", () => {
    expect(normalizeModel("airpods", "AirPods 4 con Cancelación De Ruido").model).toBe("4 anc");
    expect(normalizeModel("airpods", "AirPods 4 con ANC").model).toBe("4 anc");
    expect(normalizeModel("airpods", "AirPods 4 Con cancelación de ruido").model).toBe("4 anc");
  });
  it("los AirPods 5 con cancelación son otro modelo que los 4", () => {
    expect(normalizeModel("airpods", "AirPods 5 con cancelacion sonido").model).toBe("5 anc");
  });
  it("los Pro siempre tienen cancelación: no se agrega 'anc'", () => {
    expect(normalizeModel("airpods", "AirPods Pro 3").model).toBe("pro 3");
    expect(normalizeModel("airpods", "AirPods Pro 3 Con cancelación de ruido").model).toBe("pro 3");
  });
  it("'sin cancelación' es el modelo base", () => {
    expect(normalizeModel("airpods", "AirPods 4 Sin cancelación").model).toBe("4");
  });
});

describe("parsers con Samsung y AirPods", () => {
  it("iRosarioCentro: Samsung por almacenamiento y AirPods sin almacenamiento", () => {
    const offers = parseIRosarioCentro({
      products: [
        { model: "S26 +", category: "samsung", capacity: 256, condition: "Nuevo", priceUSD: 950 },
        { model: "S26 ULTRA", category: "samsung", capacity: 512, condition: "Nuevo", priceUSD: 1240 },
        { model: "AirPods Pro 3", category: "airpods", capacity: 0, condition: "Nuevo", priceUSD: 300 },
        { model: "AirPods 5 con cancelacion sonido", category: "airpods", capacity: 0, condition: "Nuevo", priceUSD: 250 },
      ],
    });
    expect(offers.map((o) => [configKey(o.config), o.priceUsd])).toEqual([
      ["samsung|s26 plus|256", 950],
      ["samsung|s26 ultra|512", 1240],
      ["airpods|pro 3|0", 300],
      ["airpods|5 anc|0", 250],
    ]);
  });

  it("Rosario Norte: AirPods", () => {
    const offers = parseRosarioNorte({
      items: [
        { cat: "airpods", fam: "AirPods 4 con ANC", spec: "", cond: "nuevo", usd: 210 },
        { cat: "airpods", fam: "AirPods Pro 3", spec: "", cond: "nuevo", usd: 280 },
        { cat: "otros", fam: "Magic Mouse 2", spec: "", cond: "nuevo", usd: 190 },
      ],
    });
    expect(offers.map((o) => [configKey(o.config), o.priceUsd])).toEqual([
      ["airpods|4 anc|0", 210],
      ["airpods|pro 3|0", 280],
    ]);
  });

  it("Hutec: Galaxy en Celulares y AirPods en Audio (la versión dice si tiene cancelación)", () => {
    const block = (nombre: string, categoria: string, precio: number | null, ejes: string) =>
      `  {\n    nombre: ${JSON.stringify(nombre)},\n    categoria: ${JSON.stringify(categoria)},\n    precioUsd: ${precio},\n    ejes: ${ejes},\n    etiqueta: "",\n  }`;
    const raw = [
      "const PRODUCTOS = [",
      block("Galaxy S26 Plus", "Celulares", 940, '[{"que": "Memoria", "valores": ["12 GB"]}, {"que": "Almacenamiento", "valores": ["256 GB"]}]'),
      block("AirPods 4", "Audio", 180, '[{"que": "Procesador", "valores": ["H2"]}, {"que": "Versión", "valores": ["Sin cancelación"]}]'),
      block("AirPods 4", "Audio", 240, '[{"que": "Procesador", "valores": ["H2"]}, {"que": "Versión", "valores": ["Con cancelación de ruido"]}]'),
      block("AirPods Pro 3", "Audio", 280, '[{"que": "Procesador", "valores": ["H2"]}, {"que": "Versión", "valores": ["Con cancelación de ruido"]}]'),
      block("Galaxy Watch 9", "Relojes", 400, "[]"),
      "];",
      "",
    ].join("\n");
    expect(parseHutec(raw).map((o) => [configKey(o.config), o.priceUsd])).toEqual([
      ["samsung|s26 plus|256", 940],
      ["airpods|4|0", 180],
      ["airpods|4 anc|0", 240],
      ["airpods|pro 3|0", 280],
    ]);
  });
});

describe("filas de la web", () => {
  it("Samsung con variantes: una fila por almacenamiento", () => {
    const rows = groupVariations({ id: 1153, name: "Samsung Galaxy S26 Ultra", family: "samsung" }, [
      { id: 1, price: 1100, dateModified: "2026-12-01T10:00:00", attrs: { Almacenamiento: "256GB", Color: "Negro" } },
      { id: 2, price: 1250, dateModified: "2026-12-01T10:00:00", attrs: { Almacenamiento: "512GB", Color: "Negro" } },
    ]);
    expect(rows.map((r) => [configKey(r.config), r.label, r.price, r.simple])).toEqual([
      ["samsung|s26 ultra|256", "256GB", 1100, false],
      ["samsung|s26 ultra|512", "512GB", 1250, false],
    ]);
  });

  it("AirPods sin variantes: una sola fila, sin almacenamiento", () => {
    const row = simpleProductRow(
      { id: 990, name: "AirPods 4 con Cancelación De Ruido", family: "airpods" },
      230,
      "2026-11-20T10:00:00",
    );
    expect(row).toMatchObject({
      productId: 990,
      config: { family: "airpods", model: "4 anc", storageGb: 0, screen: null, ramGb: null },
      label: "",
      price: 230,
      varies: false,
      simple: true,
      colors: [{ variationId: 990, color: "—", price: 230, inStock: true }],
      lastModified: "2026-11-20T10:00:00",
    });
  });

  it("los AirPods de la web encuentran los de la competencia", () => {
    const row = simpleProductRow({ id: 990, name: "AirPods 4 con Cancelación De Ruido", family: "airpods" }, 230, "2026-11-20");
    const matches = matchOffers(row.config, [
      { store: "rosario_norte", key: "airpods|4 anc|0", screen: null, ram_gb: null, name: "AirPods 4 con ANC", price_usd: 210 },
      { store: "irosariocentro", key: "airpods|5 anc|0", screen: null, ram_gb: null, name: "AirPods 5 con cancelacion sonido", price_usd: 250 },
    ]);
    expect(matches).toEqual({ rosario_norte: { name: "AirPods 4 con ANC", priceUsd: 210 } });
  });
});
