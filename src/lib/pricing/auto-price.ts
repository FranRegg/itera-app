import type { Currency } from "@/lib/supabase/types";

export function roundUp(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

/** Dólar para precios: blue venta del día + ajuste fijo. */
export function pricingDollar(blueSell: number, offset: number): number {
  return blueSell + offset;
}

/** Margen propio del artículo o, si no tiene, el de su categoría. null = precio manual. */
export function effectiveMargin(
  articleMargin: number | null,
  categoryMargin: number | null,
): number | null {
  return articleMargin ?? categoryMargin ?? null;
}

export function computeAutoPrice(input: {
  costAmount: number | null;
  costCurrency: Currency | null;
  marginPct: number;
  dollar: number;
  rounding: number;
}): number | null {
  if (input.costAmount === null || input.costCurrency === null) return null;
  const costArs = input.costCurrency === "USD" ? input.costAmount * input.dollar : input.costAmount;
  return roundUp(costArs * (1 + input.marginPct / 100), input.rounding);
}

const argentinaDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires",
});

/** ¿Toca el recálculo diario? Compara fechas en hora de Argentina. */
export function isRunDue(lastRunAt: string | null, todayArgentina: string): boolean {
  if (!lastRunAt) return true;
  return argentinaDate.format(new Date(lastRunAt)) !== todayArgentina;
}
