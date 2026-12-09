"use server";

import { revalidatePath } from "next/cache";
import { readCompetitors } from "@/lib/services/competitors";
import { updateSimpleProductPrice, updateVariationPrices } from "@/lib/woocommerce/tech-products";

/** `simple`: producto sin variantes (ej. AirPods); el precio va al producto y variationIds queda vacío. */
export type TechPriceChange = { productId: number; variationIds: number[]; price: number; simple?: boolean };

export async function readCompetitorsAction() {
  const result = await readCompetitors();
  revalidatePath("/precios");
  return result;
}

/** Sube precios nuevos (USD) a la web: un request por producto (variantes juntas, o el producto si es simple). */
export async function saveTechPricesAction(
  changes: TechPriceChange[],
): Promise<{ updated: number; errors: string[] }> {
  const byProduct = new Map<number, { id: number; price: number }[]>();
  const simples = new Map<number, number>();
  for (const c of changes) {
    if (!Number.isFinite(c.price) || c.price <= 0) {
      throw new Error("Los precios tienen que ser números mayores a 0");
    }
    if (c.simple) {
      simples.set(c.productId, c.price);
      continue;
    }
    const list = byProduct.get(c.productId) ?? [];
    for (const id of c.variationIds) list.push({ id, price: c.price });
    byProduct.set(c.productId, list);
  }

  let updated = 0;
  const errors: string[] = [];
  const upload = async (productId: number, send: () => Promise<void>, count: number) => {
    try {
      await send();
      updated += count;
    } catch (err) {
      console.error(`[precios] falló la subida del producto ${productId}:`, err);
      errors.push(`Producto #${productId}: ${err instanceof Error ? err.message : "error al subir"}`);
    }
  };
  await Promise.all([
    ...[...byProduct].map(([productId, updates]) =>
      upload(productId, () => updateVariationPrices(productId, updates), updates.length),
    ),
    ...[...simples].map(([productId, price]) =>
      upload(productId, () => updateSimpleProductPrice(productId, price), 1),
    ),
  ]);
  revalidatePath("/precios");
  return { updated, errors };
}
