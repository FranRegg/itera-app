import type { TrabajoImportRow } from "./types";

function toDateString(cell: unknown): string {
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function toText(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  return String(cell).trim();
}

function toNullableNumber(cell: unknown): number | null {
  if (cell === "" || cell === null || cell === undefined) return null;
  const n = Number(cell);
  return Number.isFinite(n) ? n : null;
}

function isRowEmpty(row: unknown[]): boolean {
  return row.every((cell) => cell === "" || cell === null || cell === undefined);
}

/** Recibe las filas crudas de la hoja (sin el encabezado) y las normaliza. */
export function parseTrabajosSheet(rows: unknown[][]): TrabajoImportRow[] {
  return rows
    .filter((row) => !isRowEmpty(row))
    .map((row) => ({
      jobDate: toDateString(row[0]),
      description: toText(row[1]),
      observations: toText(row[2]),
      city: toText(row[3]),
      dolarCompra: toNullableNumber(row[4]),
      dolarVenta: toNullableNumber(row[5]),
      insumos: toNullableNumber(row[6]),
      manoDeObra: toNullableNumber(row[7]),
      total: toNullableNumber(row[8]),
      suggestedClientName: null, // se completa con extractClientNames (Task 5 del plan)
    }));
}
