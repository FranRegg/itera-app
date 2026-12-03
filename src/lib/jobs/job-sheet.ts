import type { JobIntake, PartType } from "../supabase/types";
import { isIntakeEmpty, normalizeIntake } from "./intake";

/** Equipo, recepción, repuesto y garantía: lo que va en las hojas del trabajo. */
export type JobSheetInput = {
  clientPhone: string;
  deviceType: string;
  deviceModel: string;
  imei: string;
  partType: PartType | null;
  intake: unknown;
  unlockCode: string;
  /** "YYYY-MM-DD" o "" (solo se manda al editar un trabajo entregado). */
  warrantyUntil?: string;
};

export type JobSheetPayload = {
  client_phone: string | null;
  device_type: string | null;
  device_model: string | null;
  imei: string | null;
  part_type: PartType | null;
  intake: JobIntake | null;
  unlock_code: string | null;
  warranty_until?: string | null;
};

export const EMPTY_SHEET: JobSheetInput = {
  clientPhone: "",
  deviceType: "",
  deviceModel: "",
  imei: "",
  partType: null,
  intake: null,
  unlockCode: "",
};

const PART_TYPES: PartType[] = ["original", "alternative", "na"];

const textOrNull = (value: string, max = 100) => {
  const t = value.trim().slice(0, max);
  return t === "" ? null : t;
};

export function validateJobSheet(
  input: JobSheetInput,
): { ok: true; sheet: JobSheetPayload } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const imeiDigits = input.imei.replace(/\D/g, "");
  if (input.imei.trim() && imeiDigits.length !== 15) errors.push("El IMEI tiene 15 números.");

  const warranty = input.warrantyUntil?.trim();
  if (warranty && !/^\d{4}-\d{2}-\d{2}$/.test(warranty)) errors.push("La fecha de garantía no es válida.");

  if (errors.length) return { ok: false, errors };

  const intake = normalizeIntake(input.intake);
  const sheet: JobSheetPayload = {
    client_phone: textOrNull(input.clientPhone, 40),
    device_type: textOrNull(input.deviceType, 40),
    device_model: textOrNull(input.deviceModel),
    imei: imeiDigits || null,
    part_type: PART_TYPES.includes(input.partType as PartType) ? input.partType : null,
    intake: isIntakeEmpty(intake) ? null : intake,
    unlock_code: intake.codeInformed ? textOrNull(input.unlockCode, 60) : null,
  };
  if (input.warrantyUntil !== undefined) sheet.warranty_until = warranty || null;
  return { ok: true, sheet };
}

/** Estado del formulario (la recepción ya normalizada). */
export type JobSheetForm = Omit<JobSheetInput, "intake"> & { intake: JobIntake };

/** Valores iniciales del formulario a partir de un trabajo guardado (o vacíos). */
export function sheetFormFromJob(
  job?: {
    client_phone: string | null;
    device_type: string | null;
    device_model: string | null;
    imei: string | null;
    part_type: PartType | null;
    intake: unknown;
    unlock_code: string | null;
    status: string;
    warranty_until: string | null;
  } | null,
): JobSheetForm {
  if (!job) return { ...EMPTY_SHEET, intake: normalizeIntake(null) };
  return {
    clientPhone: job.client_phone ?? "",
    deviceType: job.device_type ?? "",
    deviceModel: job.device_model ?? "",
    imei: job.imei ?? "",
    partType: job.part_type,
    intake: normalizeIntake(job.intake),
    unlockCode: job.unlock_code ?? "",
    ...(job.status === "delivered" ? { warrantyUntil: job.warranty_until ?? "" } : {}),
  };
}
