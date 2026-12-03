import sharp from "sharp";

export const PHOTO_SIZE = 1200;
const INNER = Math.round(PHOTO_SIZE * 0.94); // 6 % de margen blanco
const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_PHOTOS = 12;

export function validateUpload(file: { type: string; size: number; name: string }): void {
  if (!TYPES.includes(file.type)) throw new Error(`${file.name}: tiene que ser JPG, PNG o WebP`);
  if (file.size > MAX_BYTES) throw new Error(`${file.name}: pesa más de 10 MB`);
}

/**
 * Encuadra la foto (no la modifica): fondo blanco, recorta el borde uniforme, la centra en un
 * cuadrado blanco de 1200×1200 con margen y la guarda en WebP.
 */
export async function standardizeImage(input: Buffer): Promise<Buffer> {
  const flat = await sharp(input).rotate().flatten({ background: "#ffffff" }).png().toBuffer();
  let trimmed: Buffer;
  try {
    trimmed = await sharp(flat).trim({ background: "#ffffff", threshold: 12 }).toBuffer();
  } catch {
    trimmed = flat; // imagen de un solo color: no hay nada que recortar
  }
  const fitted = await sharp(trimmed)
    .resize(INNER, INNER, { fit: "inside", background: "#ffffff" })
    .toBuffer({ resolveWithObject: true });
  const { width, height } = fitted.info;
  const left = Math.floor((PHOTO_SIZE - width) / 2);
  const top = Math.floor((PHOTO_SIZE - height) / 2);
  return sharp(fitted.data)
    .extend({
      left,
      right: PHOTO_SIZE - width - left,
      top,
      bottom: PHOTO_SIZE - height - top,
      background: "#ffffff",
    })
    .webp({ quality: 85 })
    .toBuffer();
}
