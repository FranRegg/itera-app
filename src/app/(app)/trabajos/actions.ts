"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  addJobPayment,
  createJob,
  deleteJob,
  deleteJobPayment,
  getJob,
  updateAgreedPrice,
  updateJob,
  updateJobSheet,
  updateJobStatus,
} from "@/lib/services/jobs";
import { validateJobSheet, type JobSheetInput } from "@/lib/jobs/job-sheet";
import { validateAddPayment, type AddPaymentInput } from "@/lib/jobs/job-payments";
import { isJobStatus } from "@/lib/jobs/job-status";
import type { Currency, JobStatus } from "@/lib/supabase/types";
import { listAccounts } from "@/lib/services/finance";
import { validateJobInput, type JobFormInput } from "@/lib/jobs/job-input";
import { getBlueRateForDate } from "@/lib/fx/get-blue-rate";
import type { BlueRate } from "@/lib/fx/blue-rate";

/** Dólar blue para la fecha elegida en el formulario de trabajo. */
export async function getBlueRateAction(date: string): Promise<BlueRate | null> {
  return getBlueRateForDate(date);
}

/**
 * Valida de nuevo (por si el cliente se salteó la validación) y guarda.
 * Los errores esperables se devuelven; si sale bien, redirige al detalle.
 */
export async function createJobAction(
  input: JobFormInput,
  sheetInput: JobSheetInput,
): Promise<{ errors: string[] }> {
  const accounts = await listAccounts();
  const result = validateJobInput(input, accounts);
  const sheet = validateJobSheet(sheetInput);
  if (!result.ok || !sheet.ok) {
    return { errors: [...(result.ok ? [] : result.errors), ...(sheet.ok ? [] : sheet.errors)] };
  }

  let id: string;
  try {
    id = await createJob(result.payload);
    await updateJobSheet(id, sheet.sheet);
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

function revalidateJob(id: string) {
  revalidatePath("/trabajos");
  revalidatePath(`/trabajos/${id}`);
}

export async function addJobPaymentAction(jobId: string, input: AddPaymentInput): Promise<{ errors: string[] }> {
  const [accounts, job] = await Promise.all([listAccounts(), getJob(jobId)]);
  if (!job) return { errors: ["Trabajo no encontrado."] };
  const result = validateAddPayment(input, accounts, {
    agreedInUsd: job.agreed_price !== null && job.agreed_price_currency === "USD",
  });
  if (!result.ok) return { errors: result.errors };
  try {
    await addJobPayment(jobId, result.payment);
  } catch (err) {
    console.error("[trabajos] no se pudo agregar el cobro:", err);
    return { errors: ["No se pudo guardar el cobro. Probá de nuevo."] };
  }
  revalidateJob(jobId);
  revalidatePath("/finanzas");
  return { errors: [] };
}

export async function setJobStatusAction(jobId: string, status: JobStatus): Promise<{ errors: string[] }> {
  if (!isJobStatus(status)) return { errors: ["Estado inválido."] };
  try {
    await updateJobStatus(jobId, status);
  } catch (err) {
    console.error("[trabajos] no se pudo cambiar el estado:", err);
    return { errors: ["No se pudo cambiar el estado. Probá de nuevo."] };
  }
  revalidateJob(jobId);
  return { errors: [] };
}

export async function setAgreedPriceAction(
  jobId: string,
  agreedPrice: number | null,
  currency: Currency
): Promise<{ errors: string[] }> {
  if (agreedPrice !== null && !(Number.isFinite(agreedPrice) && agreedPrice >= 0)) {
    return { errors: ["El precio acordado no puede ser negativo."] };
  }
  if (currency !== "ARS" && currency !== "USD") return { errors: ["Moneda inválida."] };
  try {
    await updateAgreedPrice(jobId, agreedPrice, currency);
  } catch (err) {
    console.error("[trabajos] no se pudo guardar el precio acordado:", err);
    return { errors: ["No se pudo guardar el precio. Probá de nuevo."] };
  }
  revalidateJob(jobId);
  return { errors: [] };
}

export async function updateJobAction(
  jobId: string,
  input: JobFormInput,
  sheetInput: JobSheetInput,
): Promise<{ errors: string[] }> {
  const job = await getJob(jobId);
  if (!job) return { errors: ["El trabajo ya no existe."] };
  const result = validateJobInput(input, [], { fixedTotal: Number(job.total_charged) });
  const sheet = validateJobSheet(sheetInput);
  if (!result.ok || !sheet.ok) {
    return { errors: [...(result.ok ? [] : result.errors), ...(sheet.ok ? [] : sheet.errors)] };
  }

  try {
    await updateJob(jobId, result.payload);
    await updateJobSheet(jobId, sheet.sheet);
  } catch (err) {
    console.error("[trabajos] no se pudo editar el trabajo:", err);
    return { errors: ["No se pudieron guardar los cambios. Probá de nuevo."] };
  }

  revalidateJob(jobId);
  revalidatePath("/stock", "layout");
  revalidatePath("/finanzas");
  redirect(`/trabajos/${jobId}`);
}

export async function deleteJobPaymentAction(transactionId: string): Promise<{ errors: string[] }> {
  let jobId: string;
  try {
    jobId = await deleteJobPayment(transactionId);
  } catch (err) {
    console.error("[trabajos] no se pudo borrar el cobro:", err);
    return { errors: ["No se pudo borrar el cobro. Probá de nuevo."] };
  }
  revalidateJob(jobId);
  revalidatePath("/finanzas");
  return { errors: [] };
}
