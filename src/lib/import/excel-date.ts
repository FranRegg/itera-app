function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * Convierte la celda de fecha del Excel a YYYY-MM-DD. Acepta celdas de fecha
 * reales y texto dd/mm/aaaa. Si la fecha es inválida (ej. "23/20/2026")
 * devuelve null para que la revisión la marque, en vez de inventar una.
 */
export function parseExcelDate(cell: unknown): string | null {
  if (cell instanceof Date) {
    return Number.isNaN(cell.getTime()) ? null : cell.toISOString().slice(0, 10);
  }
  if (typeof cell !== "string") return null;

  const match = cell.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!match) return null;
  const [day, month, year] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const valid =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return valid ? `${year}-${pad(month)}-${pad(day)}` : null;
}
