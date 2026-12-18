import { describe, expect, it } from "vitest";
import { computeJobTotals, partLineArs } from "./job-totals";

describe("partLineArs", () => {
  it("multiplica cantidad por costo en pesos", () => {
    expect(partLineArs({ quantity: 2, unitCost: 1500, unitCostCurrency: "ARS" }, null)).toBe(3000);
  });

  it("convierte un costo en USD con el dólar venta", () => {
    expect(partLineArs({ quantity: 1, unitCost: 20, unitCostCurrency: "USD" }, 1200)).toBe(24000);
  });

  it("sin dólar venta un costo en USD no se puede convertir", () => {
    expect(partLineArs({ quantity: 1, unitCost: 20, unitCostCurrency: "USD" }, null)).toBeNull();
  });

  it("un repuesto sin costo cargado cuenta 0", () => {
    expect(partLineArs({ quantity: 3, unitCost: null, unitCostCurrency: "USD" }, null)).toBe(0);
  });
});

describe("computeJobTotals", () => {
  it("insumos = repuestos + costos externos; mano de obra = total - insumos", () => {
    const totals = computeJobTotals({
      parts: [{ quantity: 2, unitCost: 1000, unitCostCurrency: "ARS" }],
      costs: [{ amount: 500 }],
      dolarVenta: null,
      total: 10000,
      manualLabor: null,
    });
    expect(totals).toEqual({ insumos: 2500, manoDeObra: 7500, faltaDolar: false });
  });

  it("convierte los repuestos en USD con el dólar venta", () => {
    const totals = computeJobTotals({
      parts: [{ quantity: 1, unitCost: 20, unitCostCurrency: "USD" }],
      costs: [],
      dolarVenta: 1200,
      total: 50000,
      manualLabor: null,
    });
    expect(totals).toEqual({ insumos: 24000, manoDeObra: 26000, faltaDolar: false });
  });

  it("marca faltaDolar si hay un costo en USD sin dólar venta", () => {
    const totals = computeJobTotals({
      parts: [{ quantity: 1, unitCost: 20, unitCostCurrency: "USD" }],
      costs: [{ amount: 1000 }],
      dolarVenta: null,
      total: 5000,
      manualLabor: null,
    });
    expect(totals.faltaDolar).toBe(true);
    expect(totals.insumos).toBe(1000);
  });

  it("un trabajo a pérdida da mano de obra negativa", () => {
    const totals = computeJobTotals({
      parts: [],
      costs: [{ amount: 120000 }],
      dolarVenta: null,
      total: 0,
      manualLabor: null,
    });
    expect(totals.manoDeObra).toBe(-120000);
  });

  it("la mano de obra cargada a mano reemplaza al cálculo", () => {
    const totals = computeJobTotals({
      parts: [],
      costs: [{ amount: 120000 }],
      dolarVenta: null,
      total: 0,
      manualLabor: 0,
    });
    expect(totals.manoDeObra).toBe(0);
    expect(totals.insumos).toBe(120000);
  });

  it("sin total todavía, la mano de obra es menos los insumos", () => {
    const totals = computeJobTotals({
      parts: [],
      costs: [{ amount: 300 }],
      dolarVenta: null,
      total: null,
      manualLabor: null,
    });
    expect(totals.manoDeObra).toBe(-300);
  });

  it("convierte los costos externos en USD con el dólar venta", () => {
    const totals = computeJobTotals({
      parts: [],
      costs: [{ amount: 1000, currency: "ARS" }, { amount: 10, currency: "USD" }],
      dolarVenta: 1200,
      total: 50000,
      manualLabor: null,
    });
    expect(totals).toEqual({ insumos: 13000, manoDeObra: 37000, faltaDolar: false });
  });

  it("marca faltaDolar si hay un costo externo en USD sin dólar venta", () => {
    const totals = computeJobTotals({
      parts: [],
      costs: [{ amount: 10, currency: "USD" }],
      dolarVenta: null,
      total: 5000,
      manualLabor: null,
    });
    expect(totals.faltaDolar).toBe(true);
  });
});
