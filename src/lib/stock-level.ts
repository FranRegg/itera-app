export type StockLevel = "ok" | "warn" | "low";

/** Nivel de stock para colorear: sin stock o bajo el mínimo es "low"; justo en el mínimo, "warn". */
export function stockLevel(actual: number, minimo: number): StockLevel {
  if (actual <= 0 || actual < minimo) return "low";
  if (actual === minimo) return "warn";
  return "ok";
}
