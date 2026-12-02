import { parseExcelDate } from "./excel-date";
import { withImportHashes } from "./import-hash";
import { parsePrice } from "./parse-price";
import type { StockImportRow } from "./types";

function toText(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  return String(cell).trim();
}

/** Celda vacía o ilegible = 1 unidad; un 0 escrito en el Excel se respeta. */
function toQuantity(cell: unknown): number {
  if (cell === null || cell === undefined || cell === "") return 1;
  const n = Number(cell);
  return Number.isFinite(n) && n >= 0 ? n : 1;
}

function isRowEmpty(row: unknown[]): boolean {
  return row.every(
    (cell) => cell === "" || cell === null || cell === undefined,
  );
}

/** Recibe las filas crudas de la hoja (sin el encabezado) y las normaliza. */
export function parseStockSheet(rows: unknown[][]): StockImportRow[] {
  const nonEmpty = rows.filter((row) => !isRowEmpty(row));
  const parsed = nonEmpty.map((row) => {
    const observations = toText(row[2]);
    return {
      purchaseDate: parseExcelDate(row[0]),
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
    // Con fecha inválida se usa el texto crudo, así el hash no cambia al corregirla en la revisión.
    parsed.map((r, i) =>
      [
        r.purchaseDate ?? `raw:${toText(nonEmpty[i][0])}`,
        r.detail,
        r.quantity,
        r.purchasePrice?.currency,
        r.purchasePrice?.amount,
      ].join("|"),
    ),
  );
  return parsed.map((r, i) => ({ ...r, importHash: hashes[i] }));
}
