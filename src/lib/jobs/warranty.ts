import type { PartType } from "../supabase/types";

/** Garantía de todos los trabajos, contada desde la entrega. */
export const WARRANTY_DAYS = 60;

export const PART_TYPE_LABELS: Record<PartType, string> = {
  original: "Original",
  alternative: "Alternativo",
  na: "No aplica",
};

/** Suma días a una fecha "YYYY-MM-DD" (sin zona horaria). */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Hasta cuándo va la garantía. Los trabajos entregados antes de que existieran las hojas no la
 * tienen guardada: se cuenta desde la entrega (o la fecha del trabajo si tampoco está).
 */
export function warrantyUntil(job: {
  warranty_until: string | null;
  delivered_at: string | null;
  job_date: string;
}): string {
  return job.warranty_until ?? addDays(job.delivered_at ?? job.job_date, WARRANTY_DAYS);
}

/**
 * Qué se guarda al marcar un trabajo como entregado: la fecha de entrega (si no estaba),
 * la garantía (si no se cargó a mano) y se borra el código de desbloqueo.
 */
export function deliveryUpdate(
  job: { delivered_at: string | null; warranty_until: string | null },
  today: string,
): { delivered_at: string; warranty_until: string; unlock_code: null } {
  const delivered = job.delivered_at ?? today;
  return {
    delivered_at: delivered,
    warranty_until: job.warranty_until ?? addDays(delivered, WARRANTY_DAYS),
    unlock_code: null,
  };
}

const COVERS = [
  "Fallas de la pieza cambiada y del trabajo realizado, con uso normal del equipo.",
  "La reparación o el cambio de esa misma pieza, sin costo, en el local.",
];

const EXCLUDES = [
  "Golpes, caídas, presión o pantallas rotas o rajadas después de la entrega.",
  "Contacto con líquidos o humedad (sensores de humedad activados).",
  "Equipos abiertos o manipulados por terceros después de la reparación.",
  "Fallas de otras partes del equipo que no fueron reparadas.",
  "Problemas de software, virus o actualizaciones del sistema (salvo en reparaciones de software).",
  "Pérdida de datos: se recomienda hacer una copia de seguridad antes de cada reparación.",
  "Desgaste normal de la batería por ciclos de carga, en reparaciones que no son de batería.",
];

const NON_ORIGINAL =
  'Mensajes del sistema de "pieza no original" o "pieza desconocida": son normales en iPhone con repuestos alternativos y no afectan el funcionamiento.';

const CONDITIONS = [
  "Presentar esta hoja o el número de trabajo.",
  "La garantía se hace efectiva en el local; envíos y traslados quedan a cargo del cliente.",
  "El equipo tiene que estar sin abrir, sin golpes y sin señales de humedad.",
];

/** Cláusulas de la hoja de garantía. La de pieza no original, solo con repuesto alternativo. */
export function warrantyClauses(partType: PartType | null): {
  covers: string[];
  excludes: string[];
  conditions: string[];
} {
  return {
    covers: COVERS,
    excludes: partType === "alternative" ? [...EXCLUDES, NON_ORIGINAL] : EXCLUDES,
    conditions: CONDITIONS,
  };
}
