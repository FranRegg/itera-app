export type SyncPlan = { action: "update"; productId: number } | { action: "create" };

export function determineSyncPlan(input: {
  woocommerce_product_id: number | null;
  wcMatchId: number | null;
}): SyncPlan {
  if (input.woocommerce_product_id) {
    return { action: "update", productId: input.woocommerce_product_id };
  }
  if (input.wcMatchId) {
    return { action: "update", productId: input.wcMatchId };
  }
  return { action: "create" };
}
