import { describe, expect, it } from "vitest";
import {
  configKey,
  normalizeModel,
  parseRamGb,
  parseScreen,
  parseStorageGb,
  sameConfig,
  type TechConfig,
} from "./normalize";

describe("parseStorageGb", () => {
  it("lee GB y TB con o sin espacio", () => {
    expect(parseStorageGb("256GB")).toBe(256);
    expect(parseStorageGb("256 GB")).toBe(256);
    expect(parseStorageGb("1TB")).toBe(1024);
    expect(parseStorageGb("1 TB")).toBe(1024);
  });
  it("toma el primero si viene con RAM", () => {
    expect(parseStorageGb("512 GB · 16 GB de RAM")).toBe(512);
  });
  it("null si no hay almacenamiento", () => {
    expect(parseStorageGb("")).toBeNull();
  });
});

describe("parseRamGb", () => {
  it("lee la RAM del texto o del atributo", () => {
    expect(parseRamGb("512 GB · 16 GB de RAM")).toBe(16);
    expect(parseRamGb("16")).toBe(16);
    expect(parseRamGb("")).toBeNull();
    expect(parseRamGb("256 GB")).toBeNull();
  });
});

describe("parseScreen", () => {
  it("lee pulgadas con cualquier tipo de comillas", () => {
    expect(parseScreen('11"')).toBe("11");
    expect(parseScreen("11''")).toBe("11");
    expect(parseScreen("13″")).toBe("13");
    expect(parseScreen("8.3″")).toBe("8");
  });
  it("redondea a pulgadas enteras (13,6\" = 13\")", () => {
    expect(parseScreen('13,6"')).toBe("13");
    expect(parseScreen("15.3″")).toBe("15");
    expect(parseScreen("13", { attribute: true })).toBe("13");
  });
  it("acepta el número solo si es valor de atributo", () => {
    expect(parseScreen("11", { attribute: true })).toBe("11");
    expect(parseScreen("iPad 11 A16")).toBeNull();
  });
});

describe("normalizeModel", () => {
  it("iPhone con y sin la palabra iPhone", () => {
    expect(normalizeModel("iphone", "iphone 17 Pro Max").model).toBe("17 pro max");
    expect(normalizeModel("iphone", "17 Pro Max").model).toBe("17 pro max");
    expect(normalizeModel("iphone", "iPhone 18 Pro Max").model).toBe("18 pro max");
  });
  it("iPhone 17 Air y iPhone Air son el mismo", () => {
    expect(normalizeModel("iphone", "iPhone 17 Air").model).toBe("air");
    expect(normalizeModel("iphone", "iPhone Air").model).toBe("air");
  });
  it("iPad: saca paréntesis y separa la pantalla", () => {
    expect(normalizeModel("ipad", "iPad Pro (M5)")).toEqual({ model: "pro m5", screen: null });
    expect(normalizeModel("ipad", "iPad Pro M5 11''")).toEqual({ model: "pro m5", screen: "11" });
    expect(normalizeModel("ipad", "iPad 11 A16 11″")).toEqual({ model: "11 a16", screen: "11" });
    expect(normalizeModel("ipad", "iPad 11 A16")).toEqual({ model: "11 a16", screen: null });
    expect(normalizeModel("ipad", "iPad 11").model).toBe("11 a16");
    expect(normalizeModel("iphone", "iPhone 11").model).toBe("11");
  });
  it("MacBook: con cualquier comilla y sin la familia", () => {
    expect(normalizeModel("macbook", 'MacBook Air M5 13"')).toEqual({ model: "air m5", screen: "13" });
    expect(normalizeModel("macbook", "MacBook Air M5 13″")).toEqual({ model: "air m5", screen: "13" });
    expect(normalizeModel("macbook", "Macbook Neo").model).toBe("neo");
    expect(normalizeModel("macbook", "Neo").model).toBe("neo");
  });
});

describe("sameConfig", () => {
  const base: TechConfig = { family: "ipad", model: "pro m5", storageGb: 256, screen: "11", ramGb: null };
  it("igual clave y pantalla", () => {
    expect(sameConfig(base, { ...base })).toBe(true);
  });
  it("pantalla distinta: no", () => {
    expect(sameConfig(base, { ...base, screen: "13" })).toBe(false);
  });
  it("si uno no informa pantalla, alcanza con la clave", () => {
    expect(sameConfig(base, { ...base, screen: null })).toBe(true);
  });
  it("RAM distinta: no; RAM informada de un solo lado: sí", () => {
    const mac: TechConfig = { family: "macbook", model: "pro m5", storageGb: 512, screen: null, ramGb: 16 };
    expect(sameConfig(mac, { ...mac, ramGb: 24 })).toBe(false);
    expect(sameConfig(mac, { ...mac, ramGb: null })).toBe(true);
  });
  it("almacenamiento distinto: no", () => {
    expect(sameConfig(base, { ...base, storageGb: 512 })).toBe(false);
  });
  it("configKey no incluye pantalla ni RAM", () => {
    expect(configKey(base)).toBe("ipad|pro m5|256");
  });
});
