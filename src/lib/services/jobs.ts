import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Currency, Job, JobCost, JobPart } from "@/lib/supabase/types";
import type { JobPayload } from "@/lib/jobs/job-input";

/**
 * Trabajos ordenados del más reciente al más viejo. La búsqueda matchea
 * descripción, cliente u observaciones; la ciudad filtra exacto.
 */
export async function listJobs(params?: { search?: string; city?: string }): Promise<Job[]> {
  const supabase = await createClient();
  let query = supabase
    .from("jobs")
    .select("*")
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

  const { data, error } = await query;
  if (error) throw error;
  return data as Job[];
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
      "*, parts:job_parts(*, article:articles(id, name)), costs:job_costs(*), payments:transactions(id, amount, currency, exchange_rate, account:accounts(name))"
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
