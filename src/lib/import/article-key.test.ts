import { describe, expect, it } from "vitest";
import { articleKey } from "./article-key";

describe("articleKey", () => {
  it("ignora mayúsculas, acentos y espacios de más", () => {
    expect(articleKey("  Batería   Ampsentrix 13 ")).toBe(articleKey("bateria ampsentrix 13"));
    expect(articleKey("Iphone 15 pro 128gb")).toBe(articleKey("iPhone 15 Pro 128GB"));
  });

  it("distingue productos que solo cambian en el modelo", () => {
    expect(articleKey("Templado 21D iphone 14 Pro")).not.toBe(articleKey("Templado 21D iphone 14 Pro Max"));
    expect(articleKey("Templado 21D Samsung A14")).not.toBe(articleKey("Templado 21D Samsung A15"));
    expect(articleKey("Hub Usb C Xaea")).not.toBe(articleKey("Hub usb A Xaea"));
  });
});
