export type SyncPlan =
  | { action: "update"; productId: number }
  | { action: "create" }
  | { action: "needs_link" };

export function determineSyncPlan(input: {
  woocommerce_product_id: number | null;
  wcMatchId: number | null;
  /** Crear un producto nuevo solo si el usuario lo pidió: si no, se pide vincular (evita duplicados). */
  allowCreate?: boolean;
}): SyncPlan {
  if (input.woocommerce_product_id) {
    return { action: "update", productId: input.woocommerce_product_id };
  }
  if (input.wcMatchId) {
    return { action: "update", productId: input.wcMatchId };
  }
  return input.allowCreate ? { action: "create" } : { action: "needs_link" };
}

/** Etiqueta con la que el tema de la web muestra el precio en pesos (sin ella lo toma como USD). */
export const PESOS_TAG_SLUG = "pesos";

export function isPesosProduct(tags: { slug: string }[]): boolean {
  return tags.some((t) => t.slug === PESOS_TAG_SLUG);
}
