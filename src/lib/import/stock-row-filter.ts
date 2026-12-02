export type StockSkipReason = "empty" | "sold" | "zero";

/**
 * Por qué una fila de la solapa Stock no se carga, o null si se carga. Lo
 * vendido y lo que tiene cantidad 0 no se importa: no crea artículo ni
 * movimientos, así Stock solo muestra lo que de verdad hay.
 */
export function stockRowSkipReason(row: {
  detail: string;
  quantity: number;
  markedSold: boolean;
}): StockSkipReason | null {
  if (!row.detail) return "empty";
  if (row.markedSold) return "sold";
  if (row.quantity <= 0) return "zero";
  return null;
}
