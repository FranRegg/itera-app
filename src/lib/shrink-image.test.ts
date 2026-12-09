import { describe, expect, it } from "vitest";
import { fitWithin, shrinkImage } from "./shrink-image";

describe("fitWithin", () => {
  it("achica el lado más largo al máximo manteniendo la proporción", () => {
    expect(fitWithin(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(fitWithin(3000, 6000, 2400)).toEqual({ width: 1200, height: 2400 });
  });

  it("no agranda fotos chicas", () => {
    expect(fitWithin(800, 600, 2000)).toEqual({ width: 800, height: 600 });
  });
});

describe("shrinkImage", () => {
  it("deja pasar los PDF sin tocarlos", async () => {
    const pdf = new File([new Uint8Array(3 * 1024 * 1024)], "factura.pdf", { type: "application/pdf" });
    expect(await shrinkImage(pdf)).toBe(pdf);
  });

  it("deja pasar imágenes livianas sin tocarlas", async () => {
    const small = new File([new Uint8Array(100 * 1024)], "foto.jpg", { type: "image/jpeg" });
    expect(await shrinkImage(small)).toBe(small);
  });
});
