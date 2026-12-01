import type { ParsedPrice } from "./parse-price";

export type StockImportRow = {
  purchaseDate: string | null; // YYYY-MM-DD; null si la celda del Excel no es una fecha válida
  detail: string;
  observations: string;
  quantity: number;
  purchasePrice: ParsedPrice;
  salePrice: ParsedPrice;
  suggestedSold: boolean;
  /** Huella de la fila original del Excel, para no importarla dos veces. */
  importHash: string;
};

export type TrabajoImportRow = {
  jobDate: string | null; // YYYY-MM-DD; null si la celda del Excel no es una fecha válida
  description: string;
  observations: string;
  city: string;
  dolarCompra: number | null;
  dolarVenta: number | null;
  insumos: number | null;
  manoDeObra: number | null;
  total: number | null;
  suggestedClientName: string | null;
  /** Huella de la fila original del Excel, para no importarla dos veces. */
  importHash: string;
};
