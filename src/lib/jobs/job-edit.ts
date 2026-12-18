import type { Currency } from "@/lib/supabase/types";
import type { JobCostInput, JobPartInput } from "./job-input";
import { computeJobTotals } from "./job-totals";

export const IMPORTED_COST_LABEL = "Insumos (importado del Excel)";

/** Lo que hace falta de un trabajo guardado para editarlo (números ya convertidos). */
export type EditableJob = {
  job_date: string;
  description: string | null;
  client_name: string | null;
  city: string | null;
  notes: string | null;
  dolar_compra_rate: number | null;
  dolar_venta_rate: number | null;
  total_charged: number;
  labor_price: number;
  historical_materials_cost: number | null;
  labor_is_manual: boolean;
  parts: { article_id: string; quantity: number; unit_cost: number | null; unit_cost_currency: Currency | null }[];
  costs: { description: string; amount: number; currency: Currency }[];
};

/** Valores iniciales del formulario en modo edición. */
export type JobFormInitial = {
  jobDate: string;
  description: string;
  clientName: string;
  city: string;
  notes: string;
  dolarCompra: number | null;
  dolarVenta: number | null;
  manualLabor: number | null;
  parts: JobPartInput[];
  costs: JobCostInput[];
};

export function jobToFormInput(job: EditableJob): JobFormInitial {
  const parts: JobPartInput[] = job.parts.map((p) => ({
    articleId: p.article_id,
    quantity: p.quantity,
    unitCost: p.unit_cost,
    unitCostCurrency: p.unit_cost_currency ?? "ARS",
  }));
  let costs: JobCostInput[] = job.costs.map((c) => ({
    description: c.description,
    amount: c.amount,
    currency: c.currency,
  }));

  // Importados del Excel: insumos como número suelto, sin repuestos ni costos.
  const materials = job.historical_materials_cost ?? 0;
  if (parts.length === 0 && costs.length === 0 && materials > 0) {
    costs = [{ description: IMPORTED_COST_LABEL, amount: materials, currency: "ARS" }];
  }

  const totals = computeJobTotals({
    parts,
    costs,
    dolarVenta: job.dolar_venta_rate,
    total: job.total_charged,
    manualLabor: null,
  });
  const matches = !totals.faltaDolar && Math.abs(totals.manoDeObra - job.labor_price) < 0.01;

  return {
    jobDate: job.job_date,
    description: job.description ?? "",
    clientName: job.client_name ?? "",
    city: job.city ?? "",
    notes: job.notes ?? "",
    dolarCompra: job.dolar_compra_rate,
    dolarVenta: job.dolar_venta_rate,
    manualLabor: job.labor_is_manual || !matches ? job.labor_price : null,
    parts,
    costs,
  };
}

/** Stock disponible al editar: el actual más lo que el trabajo ya tenía descontado. */
export function stockForEdit<T extends { id: string; stock_actual: number }>(
  articles: T[],
  jobParts: { article_id: string; quantity: number }[]
): T[] {
  const used = new Map<string, number>();
  for (const p of jobParts) used.set(p.article_id, (used.get(p.article_id) ?? 0) + p.quantity);
  return articles.map((a) => ({ ...a, stock_actual: a.stock_actual + (used.get(a.id) ?? 0) }));
}
