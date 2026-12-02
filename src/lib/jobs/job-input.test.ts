import { describe, expect, it } from "vitest";
import { validateJobInput, type JobFormInput } from "./job-input";

const base: JobFormInput = {
  jobDate: "2026-12-02",
  description: "Cambio de módulo iPhone 13",
  clientName: "",
  city: "",
  notes: "",
  dolarCompra: null,
  dolarVenta: null,
  total: 50000,
  manualLabor: null,
  parts: [],
  costs: [],
};

describe("validateJobInput", () => {
  it("un trabajo mínimo es válido y arma el payload", () => {
    const result = validateJobInput(base);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.job).toEqual({
      job_date: "2026-12-02",
      description: "Cambio de módulo iPhone 13",
      client_name: null,
      city: null,
      notes: null,
      dolar_compra_rate: null,
      dolar_venta_rate: null,
      total_charged: 50000,
      labor_price: 50000,
      historical_materials_cost: 0,
    });
    expect(result.payload.parts).toEqual([]);
    expect(result.payload.costs).toEqual([]);
  });

  it("recorta los textos", () => {
    const result = validateJobInput({ ...base, description: "  Pantalla  ", clientName: " Ana ", city: " Rosario " });
    expect(result.ok && result.payload.job).toMatchObject({
      description: "Pantalla",
      client_name: "Ana",
      city: "Rosario",
    });
  });

  it("exige descripción, fecha y total", () => {
    const result = validateJobInput({ ...base, description: " ", jobDate: "", total: null });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      "La fecha es obligatoria.",
      "Describí el trabajo.",
      "Cargá el total cobrado.",
    ]);
  });

  it("rechaza repuestos sin artículo o con cantidad 0", () => {
    const result = validateJobInput({
      ...base,
      parts: [{ articleId: "", quantity: 0, unitCost: 100, unitCostCurrency: "ARS" }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      "Repuesto 1: elegí un artículo.",
      "Repuesto 1: la cantidad tiene que ser mayor a 0.",
    ]);
  });

  it("rechaza costos externos sin concepto o sin monto", () => {
    const result = validateJobInput({ ...base, costs: [{ description: " ", amount: null }] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      "Costo externo 1: falta el concepto.",
      "Costo externo 1: cargá el monto.",
    ]);
  });

  it("exige dólar venta si hay costos en USD", () => {
    const result = validateJobInput({
      ...base,
      parts: [{ articleId: "a1", quantity: 1, unitCost: 20, unitCostCurrency: "USD" }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual(["Cargá el dólar venta para convertir los costos en USD."]);
  });

  it("calcula insumos, mano de obra y costo en USD de cada repuesto", () => {
    const result = validateJobInput({
      ...base,
      dolarVenta: 1200,
      total: 60000,
      parts: [
        { articleId: "a1", quantity: 1, unitCost: 20, unitCostCurrency: "USD" },
        { articleId: "a2", quantity: 2, unitCost: 6000, unitCostCurrency: "ARS" },
      ],
      costs: [{ description: " Tercerizado: placa ", amount: 10000 }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.job.historical_materials_cost).toBe(46000);
    expect(result.payload.job.labor_price).toBe(14000);
    expect(result.payload.parts).toEqual([
      { article_id: "a1", quantity: 1, unit_cost: 20, unit_cost_currency: "USD", unit_cost_usd: 20 },
      { article_id: "a2", quantity: 2, unit_cost: 6000, unit_cost_currency: "ARS", unit_cost_usd: 5 },
    ]);
    expect(result.payload.costs).toEqual([{ description: "Tercerizado: placa", amount: 10000 }]);
  });

  it("sin dólar venta, un repuesto en pesos queda sin costo en USD", () => {
    const result = validateJobInput({
      ...base,
      parts: [{ articleId: "a2", quantity: 1, unitCost: 6000, unitCostCurrency: "ARS" }],
    });
    expect(result.ok && result.payload.parts[0].unit_cost_usd).toBeNull();
  });
});
