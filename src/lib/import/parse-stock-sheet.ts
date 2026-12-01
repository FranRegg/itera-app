import { withImportHashes } from "./import-hash";
import { parsePrice } from "./parse-price";
import type { StockImportRow } from "./types";

function toDateString(cell: unknown): string {
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function toText(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  return String(cell).trim();
}

function toQuantity(cell: unknown): number {
  const n = Number(cell);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function isRowEmpty(row: unknown[]): boolean {
  return row.every((cell) => cell === "" || cell === null || cell === undefined);
}

/** Recibe las filas crudas de la hoja (sin el encabezado) y las normaliza. */
export function parseStockSheet(rows: unknown[][]): StockImportRow[] {
  const parsed = rows
    .filter((row) => !isRowEmpty(row))
    .map((row) => {
      const observations = toText(row[2]);
      return {
        purchaseDate: toDateString(row[0]),
        detail: toText(row[1]),
        observations,
        quantity: toQuantity(row[3]),
        purchasePrice: parsePrice((row[4] as string | number) ?? ""),
        salePrice: parsePrice((row[5] as string | number) ?? ""),
        suggestedSold: /vendi/i.test(observations),
      };
    });

  const hashes = withImportHashes(
    "stock",
    parsed.map((r) =>
      [r.purchaseDate, r.detail, r.quantity, r.purchasePrice?.currency, r.purchasePrice?.amount].join("|")
    )
  );
  return parsed.map((r, i) => ({ ...r, importHash: hashes[i] }));
}
