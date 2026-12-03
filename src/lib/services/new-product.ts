import "server-only";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { getWooCommerceClient } from "@/lib/woocommerce/client";
import { standardizeImage, validateUpload } from "@/lib/web-products/images";
import { buildNewProduct, buildVariations, type NewProductInput } from "@/lib/web-products/payload";

const BUCKET = "product-images";

function publicUrl(path: string): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`;
}

/** Encuadra una foto (1200×1200 webp, fondo blanco) y la sube al bucket público. Devuelve su URL. */
export async function uploadProductPhoto(batchId: string, file: File): Promise<string> {
  validateUpload(file);
  const webp = await standardizeImage(Buffer.from(await file.arrayBuffer()));
  const path = `web-products/${batchId.replace(/[^a-z0-9-]/gi, "")}/${randomUUID()}.webp`;
  const supabase = await createClient();
  const { error } = await supabase.storage.from(BUCKET).upload(path, webp, { contentType: "image/webp" });
  if (error) throw error;
  return publicUrl(path);
}

export function isOurPhotoUrl(url: string): boolean {
  return url.startsWith(publicUrl("web-products/"));
}

type WcCreatedProduct = { id: number; permalink: string; images: { id: number }[] };
type WcBatchResult = { create?: { id: number; error?: { message: string } }[] };

/**
 * Crea el producto variable y sus variantes. Si fallan las variantes, el producto queda creado
 * (no se borra solo) y se devuelven los errores.
 */
export async function createWebProduct(
  input: NewProductInput,
): Promise<{ productId: number; permalink: string; variations: number; errors: string[] }> {
  const client = getWooCommerceClient();
  const { data } = await client.post("products", buildNewProduct(input));
  const product = data as WcCreatedProduct;

  // WooCommerce devuelve las imágenes creadas en el mismo orden en que se mandaron.
  const imageIds = new Map<string, number>();
  input.photos.forEach((p, i) => {
    const id = product.images[i]?.id;
    if (id) imageIds.set(p.url, id);
  });

  const variations = buildVariations(input, imageIds);
  const errors: string[] = [];
  let created = 0;
  for (let i = 0; i < variations.length; i += 100) {
    try {
      const { data: batch } = await client.post(`products/${product.id}/variations/batch`, {
        create: variations.slice(i, i + 100),
      });
      for (const v of (batch as WcBatchResult).create ?? []) {
        if (v.error) errors.push(v.error.message);
        else created++;
      }
    } catch (err) {
      errors.push(err instanceof Error ? err.message : "Error al crear las variantes");
    }
  }
  return { productId: product.id, permalink: product.permalink, variations: created, errors };
}
