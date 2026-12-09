import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cheapestByConfig, parseHutec, parseIRosarioCentro, parseRosarioNorte } from "./parsers";

const fixture = (name: string) => readFileSync(join(__dirname, "__fixtures__", name), "utf8");

describe("parseRosarioNorte", () => {
  const all = parseRosarioNorte(JSON.parse(fixture("rosario-norte.json")));
  const offers = all.filter((o) => o.condition === "new");

  it("nuevos de iPhone/iPad/Mac (sin cellular) y AirPods", () => {
    expect(offers.filter((o) => o.config.family !== "airpods")).toHaveLength(5);
    expect(offers.filter((o) => o.config.family === "airpods")).toHaveLength(1);
  });
  it("usados y open box de iPhone como usados", () => {
    const used = all.filter((o) => o.condition === "used");
    expect(used.map((o) => [o.config.model, o.config.storageGb, o.priceUsd])).toEqual([
      ["17 pro max", 1024, 1390],
      ["17 pro max", 512, 1460],
    ]);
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
  const all = parseIRosarioCentro(JSON.parse(fixture("irosariocentro.json")));
  const offers = all.filter((o) => o.condition === "new");

  it("nuevos: descarta precios vacíos y otras categorías (Samsung sí entra)", () => {
    expect(offers.map((o) => o.name)).toEqual(["18 Pro Max", "Neo", "iPad Pro M5 11''", "S26"]);
  });
  it("usados premium y [USADA] como usados", () => {
    const used = all.filter((o) => o.condition === "used");
    expect(used.map((o) => [o.config.family, o.config.model, o.config.storageGb, o.priceUsd])).toEqual([
      ["iphone", "13", 128, 340],
      ["macbook", "air m2", 256, 840],
    ]);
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
  const all = parseHutec(fixture("hutec.js"));
  const offers = all.filter((o) => o.condition === "new");

  it("nuevos de iPhone/iPad/MacBook/AirPods con precio (sin próximamente)", () => {
    expect(offers.filter((o) => o.config.family !== "airpods")).toHaveLength(4);
    expect(offers.filter((o) => o.config.family === "airpods")).toHaveLength(1);
  });
  it("usado premium como usado", () => {
    const used = all.filter((o) => o.condition === "used");
    expect(used.map((o) => [o.config.model, o.config.storageGb, o.priceUsd])).toEqual([["13 pro max", 128, 310]]);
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
      { config, name: "a", priceUsd: 900, condition: "new" },
      { config, name: "b", priceUsd: 880, condition: "new" },
      { config: { ...config, storageGb: 512 }, name: "c", priceUsd: 1000, condition: "new" },
      { config, name: "d", priceUsd: 700, condition: "used" },
    ]);
    expect(result.map((o) => o.priceUsd).sort()).toEqual([1000, 700, 880]);
  });
});
