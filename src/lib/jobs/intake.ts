import type { JobIntake } from "../supabase/types";

export const SCREEN_OPTIONS = [
  { value: "ok", label: "Sin daños" },
  { value: "scratched", label: "Rayada" },
  { value: "broken", label: "Rota / rajada" },
] as const;

export const BODY_OPTIONS = [
  { value: "ok", label: "Sin daños" },
  { value: "scratched", label: "Rayada" },
  { value: "dented", label: "Golpeada" },
  { value: "broken", label: "Rota" },
] as const;

export const CAMERA_OPTIONS = [
  { value: "ok", label: "Sin daños" },
  { value: "scratched", label: "Rayadas" },
  { value: "broken", label: "Rotas" },
] as const;

export const FUNCTIONS = [
  { value: "tactil", label: "Táctil" },
  { value: "face_id", label: "Face ID / Touch ID" },
  { value: "camaras", label: "Cámaras" },
  { value: "microfono", label: "Micrófono" },
  { value: "parlante", label: "Parlante" },
  { value: "carga", label: "Carga" },
  { value: "botones", label: "Botones" },
  { value: "wifi", label: "Wi-Fi / Bluetooth" },
  { value: "senal", label: "Señal" },
] as const;

export const ACCESSORIES = [
  { value: "cargador", label: "Cargador" },
  { value: "cable", label: "Cable" },
  { value: "funda", label: "Funda" },
  { value: "chip", label: "Chip" },
  { value: "caja", label: "Caja" },
] as const;

export const EMPTY_INTAKE: JobIntake = {
  powersOn: null,
  screen: null,
  body: null,
  cameras: null,
  failing: [],
  accessories: [],
  otherAccessories: "",
  conditionNotes: "",
  codeInformed: false,
};

const MAX_TEXT = 300;

function pick<T extends string>(value: unknown, options: readonly { value: T }[]): T | null {
  return options.some((o) => o.value === value) ? (value as T) : null;
}

function pickMany(value: unknown, options: readonly { value: string }[]): string[] {
  if (!Array.isArray(value)) return [];
  return options.map((o) => o.value).filter((v) => value.includes(v));
}

const text = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, MAX_TEXT) : "");

/** Valida lo que llega del formulario o de la base: descarta valores desconocidos. */
export function normalizeIntake(raw: unknown): JobIntake {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    powersOn: typeof r.powersOn === "boolean" ? r.powersOn : null,
    screen: pick(r.screen, SCREEN_OPTIONS),
    body: pick(r.body, BODY_OPTIONS),
    cameras: pick(r.cameras, CAMERA_OPTIONS),
    failing: pickMany(r.failing, FUNCTIONS),
    accessories: pickMany(r.accessories, ACCESSORIES),
    otherAccessories: text(r.otherAccessories),
    conditionNotes: text(r.conditionNotes),
    codeInformed: r.codeInformed === true,
  };
}

export function isIntakeEmpty(i: JobIntake): boolean {
  return (
    i.powersOn === null &&
    !i.screen &&
    !i.body &&
    !i.cameras &&
    i.failing.length === 0 &&
    i.accessories.length === 0 &&
    !i.otherAccessories &&
    !i.conditionNotes &&
    !i.codeInformed
  );
}

const labelOf = (options: readonly { value: string; label: string }[], value: string | null) =>
  options.find((o) => o.value === value)?.label ?? null;

/** Líneas legibles para la ficha y la hoja. Nunca incluye el código de desbloqueo. */
export function intakeLines(i: JobIntake): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  if (i.powersOn !== null) lines.push({ label: "Enciende", value: i.powersOn ? "Sí" : "No" });
  const screen = labelOf(SCREEN_OPTIONS, i.screen);
  if (screen) lines.push({ label: "Pantalla", value: screen });
  const body = labelOf(BODY_OPTIONS, i.body);
  if (body) lines.push({ label: "Carcasa", value: body });
  const cameras = labelOf(CAMERA_OPTIONS, i.cameras);
  if (cameras) lines.push({ label: "Cámaras", value: cameras });
  if (i.failing.length) {
    lines.push({ label: "No funciona", value: i.failing.map((f) => labelOf(FUNCTIONS, f)).join(", ") });
  }
  const accessories = [...i.accessories.map((a) => labelOf(ACCESSORIES, a) as string)];
  if (i.otherAccessories) accessories.push(i.otherAccessories);
  if (accessories.length) lines.push({ label: "Accesorios", value: accessories.join(", ") });
  if (i.conditionNotes) lines.push({ label: "Observaciones", value: i.conditionNotes });
  lines.push({ label: "Informó código", value: i.codeInformed ? "Sí" : "No" });
  return lines;
}
