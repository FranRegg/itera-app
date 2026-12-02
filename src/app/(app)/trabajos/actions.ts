"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createJob, deleteJob } from "@/lib/services/jobs";
import { listAccounts } from "@/lib/services/finance";
import { validateJobInput, type JobFormInput } from "@/lib/jobs/job-input";

/**
 * Valida de nuevo (por si el cliente se salteó la validación) y guarda.
 * Los errores esperables se devuelven; si sale bien, redirige al detalle.
 */
export async function createJobAction(input: JobFormInput): Promise<{ errors: string[] }> {
  const accounts = await listAccounts();
  const result = validateJobInput(input, accounts);
  if (!result.ok) return { errors: result.errors };

  let id: string;
  try {
    id = await createJob(result.payload);
  } catch (err) {
    console.error("[trabajos] no se pudo crear el trabajo:", err);
    return { errors: ["No se pudo guardar el trabajo. Probá de nuevo."] };
  }

  revalidatePath("/trabajos");
  revalidatePath("/stock", "layout");
  revalidatePath("/finanzas");
  redirect(`/trabajos/${id}`);
}

export async function deleteJobAction(id: string) {
  await deleteJob(id);
  revalidatePath("/trabajos");
  revalidatePath("/stock", "layout");
  revalidatePath("/finanzas");
}
