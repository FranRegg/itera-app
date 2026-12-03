import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cheapestByConfig, parseHutec, parseIRosarioCentro, parseRosarioNorte } from "./parsers";

const fixture = (name: string) => readFileSync(join(__dirname, "__fixtures__", name), "utf8");

describe("parseRosarioNorte", () => {
  const offers = parseRosarioNorte(JSON.parse(fixture("rosario-norte.json")));

  it("solo nuevos de iPhone/iPad/Mac (sin usados, open box, cellular ni AirPods)", () => {
    expect(offers).toHaveLength(5);
  });
  it("iPhone 18 Pro Max 256", () => {
    expect(offers[0]).toMatchObject({
      config: { family: "iphone", model: "18 pro max", storageGb: 256, screen: null, ramGb: null },
      priceUsd: 1630,
    });
  });
  it("iPad con pantalla en el nombre", () => {
    expect(offers.find((o) => o.config.family === "ipad")?.config).toEqual({
      family: "ipad",
      model: "11 a16",
      storageGb: 128,
      screen: "11",
      ramGb: null,
    });
  });
  it("MacBook con RAM en el spec", () => {
    expect(offers.find((o) => o.config.family === "macbook")?.config).toEqual({
      family: "macbook",
      model: "air m5",
      storageGb: 512,
      screen: "13",
      ramGb: 16,
    });
  });
});

describe("parseIRosarioCentro", () => {
  const offers = parseIRosarioCentro(JSON.parse(fixture("irosariocentro.json")));

  it("descarta usados, [USADA], precios vacíos y otras categorías", () => {
    expect(offers.map((o) => o.name)).toEqual(["18 Pro Max", "Neo", "iPad Pro M5 11''"]);
  });
  it("la familia sale de la categoría", () => {
    expect(offers[0].config).toEqual({
      family: "iphone",
      model: "18 pro max",
      storageGb: 512,
      screen: null,
      ramGb: null,
    });
    expect(offers[0].priceUsd).toBe(1900);
    expect(offers[2].config).toMatchObject({ family: "ipad", model: "pro m5", screen: "11", storageGb: 256 });
  });
});

describe("parseHutec", () => {
  const offers = parseHutec(fixture("hutec.js"));

  it("solo nuevos de iPhone/iPad/MacBook con precio (sin usados, próximamente ni audio)", () => {
    expect(offers).toHaveLength(4);
  });
  it("iPhone 17 Pro Max 256", () => {
    expect(offers[0]).toMatchObject({
      config: { family: "iphone", model: "17 pro max", storageGb: 256 },
      priceUsd: 1370,
    });
  });
  it("iPad: agrega el chip al modelo y toma la pantalla de los ejes", () => {
    const ipads = offers.filter((o) => o.config.family === "ipad").map((o) => o.config);
    expect(ipads).toContainEqual(expect.objectContaining({ model: "air m4", screen: "11" }));
    expect(ipads).toContainEqual(expect.objectContaining({ model: "11 a16", screen: "11" }));
  });
  it("MacBook Neo: no agrega un chip que no es M", () => {
    expect(offers.find((o) => o.config.family === "macbook")?.config.model).toBe("neo");
  });
});

describe("cheapestByConfig", () => {
  it("deja la más barata por configuración", () => {
    const config = { family: "iphone" as const, model: "17", storageGb: 256, screen: null, ramGb: null };
    const result = cheapestByConfig([
      { config, name: "a", priceUsd: 900 },
      { config, name: "b", priceUsd: 880 },
      { config: { ...config, storageGb: 512 }, name: "c", priceUsd: 1000 },
    ]);
    expect(result.map((o) => o.priceUsd).sort()).toEqual([1000, 880]);
  });
});
