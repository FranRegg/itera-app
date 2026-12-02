export type Direction = "in" | "out";

export type FinanceCategory = {
  code: string;
  label: string;
  direction: Direction | "both";
  /** false = la usa solo el sistema (cobros de trabajos, ajustes), no se elige a mano. */
  manual: boolean;
};

export const CATEGORIES: FinanceCategory[] = [
  { code: "trabajo", label: "Trabajo", direction: "in", manual: false },
  { code: "venta", label: "Venta de equipos / accesorios", direction: "in", manual: true },
  { code: "aporte", label: "Aporte de socios", direction: "in", manual: true },
  { code: "otro_ingreso", label: "Otro ingreso", direction: "in", manual: true },
  { code: "compra_stock", label: "Compra de stock", direction: "out", manual: true },
  { code: "tercerizados", label: "Tercerizados", direction: "out", manual: true },
  { code: "retiro", label: "Retiro de socios", direction: "out", manual: true },
  { code: "gastos_fijos", label: "Gastos fijos (alquiler, servicios, internet)", direction: "out", manual: true },
  { code: "publicidad", label: "Publicidad", direction: "out", manual: true },
  { code: "otro_gasto", label: "Otro gasto", direction: "out", manual: true },
  { code: "ajuste", label: "Ajuste de saldo", direction: "both", manual: false },
];

export function manualCategories(direction: Direction): FinanceCategory[] {
  return CATEGORIES.filter((c) => c.manual && c.direction === direction);
}

export function isManualCategory(code: string, direction: Direction): boolean {
  return manualCategories(direction).some((c) => c.code === code);
}

export function categoryLabel(code: string | null): string | null {
  if (code === null) return null;
  return CATEGORIES.find((c) => c.code === code)?.label ?? code;
}
