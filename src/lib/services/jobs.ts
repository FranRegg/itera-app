import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Job } from "@/lib/supabase/types";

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
