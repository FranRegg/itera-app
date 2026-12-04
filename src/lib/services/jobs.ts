import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Currency, Job, JobCost, JobPart, JobStatus } from "@/lib/supabase/types";
import type { JobPayload } from "@/lib/jobs/job-input";
import type { AddPaymentPayload } from "@/lib/jobs/job-payments";
import {
  OPEN_STATUSES,
  jobPending,
  pendingInArs,
  summarizeOpenJobs,
  type JobFilter,
  type PaidLine,
  type Pending,
} from "@/lib/jobs/job-status";
import type { JobSheetPayload } from "@/lib/jobs/job-sheet";
import { deliveryUpdate } from "@/lib/jobs/warranty";
import { todayInArgentina } from "@/lib/dates";

/**
 * Trabajos ordenados del más reciente al más viejo. La búsqueda matchea
 * descripción, cliente u observaciones; la ciudad filtra exacto.
 */
export type JobListItem = Job & { payments: PaidLine[] };

export async function listJobs(params?: {
  search?: string;
  city?: string;
  status?: JobFilter;
}): Promise<JobListItem[]> {
  const supabase = await createClient();
  let query = supabase
    .from("jobs")
    .select("*, payments:transactions(amount, currency, usd_rate)")
    .order("job_date", { ascending: false })
    .order("created_at", { ascending: false });

  // Comas y paréntesis rompen la sintaxis del filtro `or` de PostgREST.
  const search = params?.search?.replace(/[,()]/g, " ").trim();
  if (search) {
    const pattern = `%${search}%`;
    query = query.or(
      `description.ilike.${pattern},client_name.ilike.${pattern},notes.ilike.${pattern}`
    );
  }
  if (params?.city) {
    query = query.eq("city", params.city);
  }
  if (params?.status === "open") query = query.in("status", OPEN_STATUSES);
  if (params?.status === "delivered") query = query.eq("status", "delivered");

  const { data, error } = await query;
  if (error) throw error;
  return data as unknown as JobListItem[];
}

/** Ciudades distintas cargadas en trabajos, para el filtro. */
export async function listJobCities(): Promise<string[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("jobs").select("city").not("city", "is", null);
  if (error) throw error;
  const cities = new Set((data ?? []).map((row) => row.city as string).filter(Boolean));
  return [...cities].sort((a, b) => a.localeCompare(b, "es"));
}

export type JobPaymentDetail = {
  id: string;
  amount: number;
  currency: Currency;
  exchange_rate: number;
  usd_rate: number | null;
  tx_date: string;
  account: { name: string } | null;
};

export type JobDetail = Job & {
  parts: (JobPart & { article: { id: string; name: string } | null })[];
  costs: JobCost[];
  payments: JobPaymentDetail[];
};

/** Guarda el trabajo con sus repuestos (descontando stock) y costos. Devuelve el id. */
export async function createJob(payload: JobPayload): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_create_job", {
    p_job: payload.job,
    p_parts: payload.parts,
    p_costs: payload.costs,
    p_payments: payload.payments,
  });
  if (error) throw error;
  return data as string;
}

export async function getJob(id: string): Promise<JobDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select(
      "*, parts:job_parts(*, article:articles(id, name)), costs:job_costs(*), payments:transactions(id, amount, currency, exchange_rate, usd_rate, tx_date, account:accounts(name))"
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as JobDetail | null;
}

/** Borra el trabajo y devuelve al stock los repuestos que usó. */
export async function deleteJob(id: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_delete_job", { p_job_id: id });
  if (error) throw error;
}

/** Cantidad de trabajos en curso y lo que falta cobrar de ellos. */
export async function openJobsSummary(): Promise<{ inProgress: number; ready: number; pendingArs: number }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select(
      "status, agreed_price, agreed_price_currency, dolar_venta_rate, total_charged, payments:transactions(amount, currency, usd_rate)"
    )
    .in("status", OPEN_STATUSES);
  if (error) throw error;
  return summarizeOpenJobs(
    data.map((j) => {
      const dolarVenta = j.dolar_venta_rate === null ? null : Number(j.dolar_venta_rate);
      const pending = jobPendingOf({ ...j, dolar_venta_rate: dolarVenta } as JobPendingSource);
      return { status: j.status as JobStatus, pendingArs: pendingInArs(pending, dolarVenta) };
    })
  );
}

/** Agrega un cobro: ingreso en la cuenta, total cobrado y mano de obra (en la base). */
export async function addJobPayment(jobId: string, payment: AddPaymentPayload): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_add_job_payment", {
    p_job_id: jobId,
    p_account_id: payment.account_id,
    p_amount: payment.amount,
    p_exchange_rate: payment.exchange_rate,
    p_date: payment.tx_date,
    p_usd_rate: payment.usd_rate,
  });
  if (error) throw error;
}

export async function updateJobStatus(jobId: string, status: JobStatus): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.from("jobs").update({ status }).eq("id", jobId);
  if (error) throw error;
  await applyDeliveryIfNeeded(jobId);
}

/** Guarda equipo, recepción, repuesto, código y (si viene) la garantía cargada a mano. */
export async function updateJobSheet(jobId: string, sheet: JobSheetPayload): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.from("jobs").update(sheet).eq("id", jobId);
  if (error) throw error;
  await applyDeliveryIfNeeded(jobId);
}

/**
 * Si el trabajo está entregado: completa la fecha de entrega y la garantía (si faltan) y borra
 * el código de desbloqueo.
 */
export async function applyDeliveryIfNeeded(jobId: string): Promise<void> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select("status, delivered_at, warranty_until, unlock_code")
    .eq("id", jobId)
    .single();
  if (error) throw error;
  const job = data as Pick<Job, "status" | "delivered_at" | "warranty_until" | "unlock_code">;
  if (job.status !== "delivered") return;
  if (job.delivered_at && job.warranty_until && job.unlock_code === null) return;
  const { error: updateError } = await supabase
    .from("jobs")
    .update(deliveryUpdate(job, todayInArgentina()))
    .eq("id", jobId);
  if (updateError) throw updateError;
}

export async function updateAgreedPrice(
  jobId: string,
  agreedPrice: number | null,
  currency: Currency
): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("jobs")
    .update({ agreed_price: agreedPrice, agreed_price_currency: currency })
    .eq("id", jobId);
  if (error) throw error;
}

/** Reemplaza datos, repuestos y costos del trabajo; el stock se ajusta en la base. */
export async function updateJob(jobId: string, payload: JobPayload): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_update_job", {
    p_job_id: jobId,
    p_job: payload.job,
    p_parts: payload.parts,
    p_costs: payload.costs,
  });
  if (error) throw error;
}

/** Borra un cobro del trabajo y devuelve el id del trabajo. */
export async function deleteJobPayment(transactionId: string): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_delete_job_payment", { p_transaction_id: transactionId });
  if (error) throw error;
  return data as string;
}

type JobPendingSource = {
  agreed_price: number | string | null;
  agreed_price_currency: Currency | null;
  total_charged: number | string;
  dolar_venta_rate: number | string | null;
  payments: { amount: number | string; currency: Currency; usd_rate: number | string | null }[];
};

const numOrNull = (v: number | string | null) => (v === null ? null : Number(v));

/** Lo que falta cobrar de un trabajo leído de la base (los numeric pueden venir como texto). */
export function jobPendingOf(job: JobPendingSource): Pending | null {
  return jobPending(
    {
      agreed_price: numOrNull(job.agreed_price),
      agreed_price_currency: job.agreed_price_currency ?? "ARS",
      total_charged: Number(job.total_charged),
      dolar_venta_rate: numOrNull(job.dolar_venta_rate),
    },
    (job.payments ?? []).map((p) => ({
      amount: Number(p.amount),
      currency: p.currency,
      usd_rate: numOrNull(p.usd_rate),
    }))
  );
}
