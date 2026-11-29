import { describe, expect, it } from "vitest";
import { determineSyncPlan } from "./sync-plan";

describe("determineSyncPlan", () => {
  it("actualiza el producto ya vinculado si el artículo tiene woocommerce_product_id", () => {
    const plan = determineSyncPlan({ woocommerce_product_id: 42, wcMatchId: null });
    expect(plan).toEqual({ action: "update", productId: 42 });
  });

  it("actualiza el producto encontrado por SKU si no hay vínculo previo", () => {
    const plan = determineSyncPlan({ woocommerce_product_id: null, wcMatchId: 99 });
    expect(plan).toEqual({ action: "update", productId: 99 });
  });

  it("prioriza el vínculo ya guardado por sobre un match por SKU", () => {
    const plan = determineSyncPlan({ woocommerce_product_id: 42, wcMatchId: 99 });
    expect(plan).toEqual({ action: "update", productId: 42 });
  });

  it("crea un producto nuevo si no hay vínculo ni match por SKU", () => {
    const plan = determineSyncPlan({ woocommerce_product_id: null, wcMatchId: null });
    expect(plan).toEqual({ action: "create" });
  });
});
