import type { Currency, JobStatus } from "@/lib/supabase/types";

export const JOB_STATUSES: JobStatus[] = ["in_progress", "ready", "delivered"];

/** Estados "en curso": todavía no se entregó. */
export const OPEN_STATUSES: JobStatus[] = ["in_progress", "ready"];

const LABELS: Record<JobStatus, string> = {
  in_progress: "En reparación",
  ready: "Listo para retirar",
  delivered: "Entregado",
};

export function jobStatusLabel(status: JobStatus): string {
  return LABELS[status];
}

export function isJobStatus(value: unknown): value is JobStatus {
  return typeof value === "string" && (JOB_STATUSES as string[]).includes(value);
}

export type JobFilter = "all" | "open" | "delivered";

/** Valor del parámetro `estado` de la lista → filtro. */
export function parseJobFilter(value: string | undefined): JobFilter {
  if (value === "en-curso") return "open";
  if (value === "entregados") return "delivered";
  return "all";
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Lo que falta cobrar; null si no hay precio acordado. Nunca negativo. */
export function pendingBalance(agreedPrice: number | null, totalCharged: number): number | null {
  if (agreedPrice === null) return null;
  return Math.max(0, round2(agreedPrice - totalCharged));
}

/** Un cobro guardado: en pesos lleva el blue venta del día del pago si el precio era en USD. */
export type PaidLine = { amount: number; currency: Currency; usd_rate: number | null };

export type Pending = { amount: number; currency: Currency };

/**
 * Lo que falta cobrar, en la moneda del precio acordado. En USD: los cobros en dólares
 * descuentan tal cual y los en pesos se pasan con su blue venta (o el dólar venta del
 * trabajo si no lo tienen). Null si no hay precio o falta una cotización.
 */
export function jobPending(
  job: {
    agreed_price: number | null;
    agreed_price_currency: Currency;
    total_charged: number;
    dolar_venta_rate: number | null;
  },
  payments: PaidLine[]
): Pending | null {
  if (job.agreed_price === null) return null;
  if (job.agreed_price_currency !== "USD") {
    return { amount: pendingBalance(job.agreed_price, job.total_charged) as number, currency: "ARS" };
  }
  let paidUsd = 0;
  for (const p of payments) {
    if (p.currency === "USD") {
      paidUsd += p.amount;
      continue;
    }
    const rate = p.usd_rate && p.usd_rate > 0 ? p.usd_rate : job.dolar_venta_rate;
    if (!rate || !(rate > 0)) return null;
    paidUsd += p.amount / rate;
  }
  return { amount: Math.max(0, round2(job.agreed_price - paidUsd)), currency: "USD" };
}

/** Saldo en pesos para sumar en el resumen: los USD al dólar venta del trabajo (0 si no hay). */
export function pendingInArs(pending: Pending | null, dolarVenta: number | null): number {
  if (!pending) return 0;
  if (pending.currency === "ARS") return pending.amount;
  return dolarVenta && dolarVenta > 0 ? round2(pending.amount * dolarVenta) : 0;
}

/** Resumen de los trabajos en curso para la lista. */
export function summarizeOpenJobs(
  jobs: { status: JobStatus; pendingArs: number }[]
): { inProgress: number; ready: number; pendingArs: number } {
  let inProgress = 0;
  let ready = 0;
  let pendingArs = 0;
  for (const job of jobs) {
    if (job.status === "delivered") continue;
    if (job.status === "in_progress") inProgress++;
    else ready++;
    pendingArs += job.pendingArs;
  }
  return { inProgress, ready, pendingArs: round2(pendingArs) };
}
