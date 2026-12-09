/**
 * Achica fotos en el navegador antes de mandarlas al servidor: en Vercel cada
 * pedido tiene un tope de 4.5 MB, y una foto de celular suele pesar más.
 * Lo que no es imagen (PDF) o no se puede decodificar (HEIC en Chrome) pasa tal cual.
 */

/** Por debajo de este peso no se toca: ya entra holgado. */
const SKIP_BELOW_BYTES = 1.5 * 1024 * 1024;

/** Medidas para que el lado más largo no pase de `maxSide`, sin agrandar nunca. */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

export async function shrinkImage(file: File, maxSide = 2000, quality = 0.85): Promise<File> {
  if (!file.type.startsWith("image/") || file.size < SKIP_BELOW_BYTES) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    // Fondo blanco: un PNG con transparencia pasado a JPEG quedaría negro.
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", quality));
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}

/** Reemplaza dentro del FormData el archivo del campo `field` por su versión achicada. */
export async function shrinkImageField(formData: FormData, field: string, maxSide?: number): Promise<void> {
  const value = formData.get(field);
  if (!(value instanceof File) || value.size === 0) return;
  formData.set(field, await shrinkImage(value, maxSide));
}
