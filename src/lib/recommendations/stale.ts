const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** True si no hay recomendación o la última tiene más de 7 días. */
export function isStale(generatedAt: string | null, nowMs: number = Date.now()): boolean {
  if (generatedAt === null) return true;
  return nowMs - Date.parse(generatedAt) > WEEK_MS;
}
