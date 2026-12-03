import { describe, expect, it } from "vitest";
import { determineSyncPlan, isPesosProduct } from "./sync-plan";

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

  it("crea un producto nuevo solo si se pidió explícitamente", () => {
    const plan = determineSyncPlan({ woocommerce_product_id: null, wcMatchId: null, allowCreate: true });
    expect(plan).toEqual({ action: "create" });
  });

  it("sin vínculo, sin match y sin permiso para crear: pide vincular (no duplica)", () => {
    const plan = determineSyncPlan({ woocommerce_product_id: null, wcMatchId: null, allowCreate: false });
    expect(plan).toEqual({ action: "needs_link" });
  });
});

describe("isPesosProduct", () => {
  it("es en pesos si tiene la etiqueta pesos", () => {
    expect(isPesosProduct([{ slug: "pesos" }])).toBe(true);
  });
  it("sin la etiqueta, la web lo muestra en dólares", () => {
    expect(isPesosProduct([])).toBe(false);
    expect(isPesosProduct([{ slug: "oferta" }])).toBe(false);
  });
});
