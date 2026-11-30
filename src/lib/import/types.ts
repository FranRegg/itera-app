import type { ParsedPrice } from "./parse-price";

export type StockImportRow = {
  purchaseDate: string; // YYYY-MM-DD
  detail: string;
  observations: string;
  quantity: number;
  purchasePrice: ParsedPrice;
  salePrice: ParsedPrice;
  suggestedSold: boolean;
};

export type TrabajoImportRow = {
  jobDate: string; // YYYY-MM-DD
  description: string;
  observations: string;
  city: string;
  dolarCompra: number | null;
  dolarVenta: number | null;
  insumos: number | null;
  manoDeObra: number | null;
  total: number | null;
  suggestedClientName: string | null;
};
