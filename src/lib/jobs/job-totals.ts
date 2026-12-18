import type { Currency } from "@/lib/supabase/types";

export type PartCostLine = {
  quantity: number;
  unitCost: number | null;
  unitCostCurrency: Currency;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Costo en pesos de una línea de repuesto. Un repuesto sin costo cargado
 * cuenta 0; uno en USD se convierte con el dólar venta, y si no hay dólar
 * venta devuelve null (no se puede convertir).
 */
export function partLineArs(line: PartCostLine, dolarVenta: number | null): number | null {
  if (line.unitCost === null) return 0;
  const subtotal = line.quantity * line.unitCost;
  if (line.unitCostCurrency === "ARS") return subtotal;
  if (!dolarVenta || dolarVenta <= 0) return null;
  return subtotal * dolarVenta;
}

/**
 * Un costo externo en pesos. Uno en USD se convierte con el dólar venta; sin
 * dólar venta devuelve null. Sin moneda cuenta como pesos.
 */
export function costLineArs(
  cost: { amount: number | null; currency?: Currency },
  dolarVenta: number | null
): number | null {
  const amount = cost.amount ?? 0;
  if (cost.currency !== "USD" || amount === 0) return amount;
  if (!dolarVenta || dolarVenta <= 0) return null;
  return amount * dolarVenta;
}

/**
 * Montos de un trabajo, como en el Excel: insumos = repuestos de stock +
 * costos externos; mano de obra = total cobrado − insumos, salvo que se haya
 * cargado a mano.
 */
export function computeJobTotals(input: {
  parts: PartCostLine[];
  costs: { amount: number | null; currency?: Currency }[];
  dolarVenta: number | null;
  total: number | null;
  manualLabor: number | null;
}): { insumos: number; manoDeObra: number; faltaDolar: boolean } {
  let insumos = 0;
  let faltaDolar = false;

  for (const part of input.parts) {
    const ars = partLineArs(part, input.dolarVenta);
    if (ars === null) faltaDolar = true;
    else insumos += ars;
  }
  for (const cost of input.costs) {
    const ars = costLineArs(cost, input.dolarVenta);
    if (ars === null) faltaDolar = true;
    else insumos += ars;
  }

  insumos = round2(insumos);
  const manoDeObra = input.manualLabor ?? round2((input.total ?? 0) - insumos);
  return { insumos, manoDeObra, faltaDolar };
}
