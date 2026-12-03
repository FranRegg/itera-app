"use server";

import { revalidatePath } from "next/cache";
import { readCompetitors } from "@/lib/services/competitors";
import { updateVariationPrices } from "@/lib/woocommerce/tech-products";

export type TechPriceChange = { productId: number; variationIds: number[]; price: number };

export async function readCompetitorsAction() {
  const result = await readCompetitors();
  revalidatePath("/precios");
  return result;
}

/** Sube precios nuevos (USD) a las variantes de la web: un request por producto. */
export async function saveTechPricesAction(
  changes: TechPriceChange[],
): Promise<{ updated: number; errors: string[] }> {
  const byProduct = new Map<number, { id: number; price: number }[]>();
  for (const c of changes) {
    if (!Number.isFinite(c.price) || c.price <= 0) {
      throw new Error("Los precios tienen que ser números mayores a 0");
    }
    const list = byProduct.get(c.productId) ?? [];
    for (const id of c.variationIds) list.push({ id, price: c.price });
    byProduct.set(c.productId, list);
  }

  let updated = 0;
  const errors: string[] = [];
  await Promise.all(
    [...byProduct].map(async ([productId, updates]) => {
      try {
        await updateVariationPrices(productId, updates);
        updated += updates.length;
      } catch (err) {
        console.error(`[precios] falló la subida del producto ${productId}:`, err);
        errors.push(`Producto #${productId}: ${err instanceof Error ? err.message : "error al subir"}`);
      }
    }),
  );
  revalidatePath("/precios");
  return { updated, errors };
}
