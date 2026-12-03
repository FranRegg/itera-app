import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { standardizeImage, validateUpload } from "./images";

const solid = (w: number, h: number, bg: string, channels: 3 | 4 = 3) =>
  sharp({ create: { width: w, height: h, channels, background: bg } });

describe("standardizeImage", () => {
  it("foto rectangular con borde blanco → 1200×1200 webp, producto centrado", async () => {
    // Rectángulo azul de 600×200 dentro de un fondo blanco de 800×400.
    const product = await solid(600, 200, "#2050c0").png().toBuffer();
    const input = await solid(800, 400, "#ffffff").composite([{ input: product, left: 100, top: 100 }]).jpeg().toBuffer();
    const out = await standardizeImage(input);
    const meta = await sharp(out).metadata();
    expect(meta).toMatchObject({ format: "webp", width: 1200, height: 1200 });
    // Recortado el borde blanco, el producto ocupa todo el ancho útil (1128 px): el centro es azul.
    const { data } = await sharp(out).extract({ left: 600, top: 600, width: 1, height: 1 }).raw().toBuffer({ resolveWithObject: true });
    expect(data[2]).toBeGreaterThan(150);
    expect(data[0]).toBeLessThan(80);
  });

  it("PNG transparente → fondo blanco", async () => {
    const input = await solid(300, 300, "#00000000", 4)
      .composite([{ input: await solid(100, 100, "#ff0000").png().toBuffer(), left: 100, top: 100 }])
      .png()
      .toBuffer();
    const out = await standardizeImage(input);
    const { data } = await sharp(out).extract({ left: 5, top: 5, width: 1, height: 1 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    expect([...data]).toEqual([255, 255, 255]);
  });

  it("imagen de un solo color no rompe", async () => {
    const out = await standardizeImage(await solid(50, 50, "#ffffff").png().toBuffer());
    expect((await sharp(out).metadata()).width).toBe(1200);
  });
});

describe("validateUpload", () => {
  it("acepta JPG, PNG y WebP de hasta 10 MB", () => {
    expect(() => validateUpload({ type: "image/jpeg", size: 1_000_000, name: "a.jpg" })).not.toThrow();
    expect(() => validateUpload({ type: "image/gif", size: 1000, name: "a.gif" })).toThrow(/JPG, PNG o WebP/);
    expect(() => validateUpload({ type: "image/png", size: 11 * 1024 * 1024, name: "a.png" })).toThrow(/10 MB/);
  });
});
