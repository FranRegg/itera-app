import { describe, expect, it } from "vitest";
import { IMPORTED_COST_LABEL, jobToFormInput, stockForEdit, type EditableJob } from "./job-edit";

const base: EditableJob = {
  job_date: "2026-11-30",
  description: "Cambio de batería iPhone 11",
  client_name: "Ana",
  city: null,
  notes: null,
  dolar_compra_rate: 1200,
  dolar_venta_rate: 1250,
  total_charged: 50000,
  labor_price: 30000,
  historical_materials_cost: 20000,
  labor_is_manual: false,
  parts: [{ article_id: "a1", quantity: 1, unit_cost: 16, unit_cost_currency: "USD" }],
  costs: [],
};

describe("jobToFormInput", () => {
  it("pasa datos y repuestos; la mano de obra se recalcula si coincide", () => {
    expect(jobToFormInput(base)).toEqual({
      jobDate: "2026-11-30",
      description: "Cambio de batería iPhone 11",
      clientName: "Ana",
      city: "",
      notes: "",
      dolarCompra: 1200,
      dolarVenta: 1250,
      manualLabor: null,
      parts: [{ articleId: "a1", quantity: 1, unitCost: 16, unitCostCurrency: "USD" }],
      costs: [],
    });
  });

  it("trabajo importado: los insumos pasan a un costo externo", () => {
    const result = jobToFormInput({
      ...base,
      parts: [],
      historical_materials_cost: 12000,
      labor_price: 38000,
    });
    expect(result.costs).toEqual([{ description: IMPORTED_COST_LABEL, amount: 12000, currency: "ARS" }]);
    expect(result.manualLabor).toBeNull();
  });

  it("mano de obra manual si estaba marcada o si no coincide", () => {
    expect(jobToFormInput({ ...base, labor_is_manual: true }).manualLabor).toBe(30000);
    expect(jobToFormInput({ ...base, labor_price: 25000 }).manualLabor).toBe(25000);
  });

  it("sin insumos ni repuestos no agrega costo", () => {
    const result = jobToFormInput({ ...base, parts: [], historical_materials_cost: 0, labor_price: 50000 });
    expect(result.costs).toEqual([]);
  });
});

describe("stockForEdit", () => {
  it("suma al stock lo que el trabajo ya tenía descontado", () => {
    expect(
      stockForEdit(
        [
          { id: "a1", name: "Batería", stock_actual: 2 },
          { id: "a2", name: "Módulo", stock_actual: 0 },
        ],
        [
          { article_id: "a1", quantity: 1 },
          { article_id: "a1", quantity: 2 },
        ]
      )
    ).toEqual([
      { id: "a1", name: "Batería", stock_actual: 5 },
      { id: "a2", name: "Módulo", stock_actual: 0 },
    ]);
  });
});
