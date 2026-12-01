import { withImportHashes } from "./import-hash";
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

/** Una cotización de dólar en 0 en el Excel significa "sin dato", no un dólar a $0. */
function toExchangeRate(cell: unknown): number | null {
  const n = toNullableNumber(cell);
  return n === 0 ? null : n;
}

function isRowEmpty(row: unknown[]): boolean {
  return row.every((cell) => cell === "" || cell === null || cell === undefined);
}

/** Recibe las filas crudas de la hoja (sin el encabezado) y las normaliza. */
export function parseTrabajosSheet(rows: unknown[][]): TrabajoImportRow[] {
  const parsed = rows
    .filter((row) => !isRowEmpty(row))
    .map((row) => ({
      jobDate: toDateString(row[0]),
      description: toText(row[1]),
      observations: toText(row[2]),
      city: toText(row[3]),
      dolarCompra: toExchangeRate(row[4]),
      dolarVenta: toExchangeRate(row[5]),
      insumos: toNullableNumber(row[6]),
      manoDeObra: toNullableNumber(row[7]),
      total: toNullableNumber(row[8]),
      suggestedClientName: null, // se completa con extractClientNames (Task 5 del plan)
    }));

  const hashes = withImportHashes(
    "job",
    parsed.map((r) => [r.jobDate, r.description, r.total ?? 0].join("|"))
  );
  return parsed.map((r, i) => ({ ...r, importHash: hashes[i] }));
}
