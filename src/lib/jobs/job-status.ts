import type { JobStatus } from "@/lib/supabase/types";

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

/** Resumen de los trabajos en curso para la lista. */
export function summarizeOpenJobs(
  jobs: { status: JobStatus; agreed_price: number | null; total_charged: number }[]
): { inProgress: number; ready: number; pendingArs: number } {
  let inProgress = 0;
  let ready = 0;
  let pendingArs = 0;
  for (const job of jobs) {
    if (job.status === "delivered") continue;
    if (job.status === "in_progress") inProgress++;
    else ready++;
    pendingArs += pendingBalance(job.agreed_price, job.total_charged) ?? 0;
  }
  return { inProgress, ready, pendingArs: round2(pendingArs) };
}
