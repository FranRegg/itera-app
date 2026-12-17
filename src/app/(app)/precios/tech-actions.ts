"use server";

import { revalidatePath } from "next/cache";
import { readCompetitors } from "@/lib/services/competitors";
import { markTechReviewed } from "@/lib/services/tech-prices";
import { setStock, updateSimpleProductPrice, updateVariationPrices } from "@/lib/woocommerce/tech-products";

/** Marca sin stock momentáneamente (o de nuevo con stock) una fila entera, un color o un producto simple. */
export async function setTechStockAction(input: {
  productId: number;
  simple: boolean;
  variationIds: number[];
  inStock: boolean;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const { productId, simple, inStock } = input;
  const variationIds = input.variationIds.filter((id) => Number.isInteger(id) && id > 0);
  if (!Number.isInteger(productId) || productId <= 0) return { ok: false, error: "Producto inválido" };
  if (!simple && variationIds.length === 0) return { ok: false, error: "No hay variantes para cambiar" };
  try {
    await setStock(simple ? { productId, simple: true } : { productId, simple: false, variationIds }, inStock);
  } catch (err) {
    console.error(`[precios] no se pudo cambiar el stock del producto ${productId}:`, err);
    return { ok: false, error: err instanceof Error ? err.message : "No se pudo cambiar el stock en la web" };
  }
  revalidatePath("/precios");
  return { ok: true };
}

/** `simple`: producto sin variantes (ej. AirPods); el precio va al producto y variationIds queda vacío. */
export type TechPriceChange = { productId: number; variationIds: number[]; price: number; simple?: boolean };

/** "Marcar todo como revisado": apaga los avisos de precios viejos por otros 7 días, sin tocar la web. */
export async function markTechReviewedAction(): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await markTechReviewed();
  } catch (err) {
    console.error("[precios] no se pudo marcar tecnología como revisada:", err);
    return { ok: false, error: "No se pudo guardar la revisión. ¿Corriste la migración 0020?" };
  }
  revalidatePath("/precios");
  return { ok: true };
}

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
