import { describe, expect, it } from "vitest";
import { categoryLabel, isManualCategory, manualCategories } from "./categories";

describe("categorías", () => {
  it("los ingresos manuales no incluyen Trabajo ni Ajuste", () => {
    expect(manualCategories("in").map((c) => c.code)).toEqual(["venta", "aporte", "otro_ingreso"]);
  });

  it("los egresos manuales", () => {
    expect(manualCategories("out").map((c) => c.code)).toEqual([
      "compra_stock",
      "tercerizados",
      "retiro",
      "gastos_fijos",
      "publicidad",
      "otro_gasto",
    ]);
  });

  it("una categoría de egreso no vale para un ingreso", () => {
    expect(isManualCategory("retiro", "out")).toBe(true);
    expect(isManualCategory("retiro", "in")).toBe(false);
    expect(isManualCategory("trabajo", "in")).toBe(false);
  });

  it("devuelve la etiqueta, o null sin categoría", () => {
    expect(categoryLabel("gastos_fijos")).toBe("Gastos fijos (alquiler, servicios, internet)");
    expect(categoryLabel(null)).toBeNull();
  });
});
