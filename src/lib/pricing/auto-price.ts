import type { Currency } from "@/lib/supabase/types";

/** Redondea hacia arriba al múltiplo de step (con tolerancia para errores de coma flotante: 20 × 1.6). */
export function roundUp(value: number, step: number): number {
  return Math.ceil(value / step - 1e-9) * step;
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

/**
 * Precio de venta en la moneda en que la web muestra el producto (target, ARS por defecto).
 * ARS: redondeo hacia arriba a `rounding`; USD: al dólar entero.
 */
export function computeAutoPrice(input: {
  costAmount: number | null;
  costCurrency: Currency | null;
  marginPct: number;
  dollar: number;
  rounding: number;
  target?: Currency;
}): number | null {
  if (input.costAmount === null || input.costCurrency === null) return null;
  const factor = 1 + input.marginPct / 100;
  if (input.target === "USD") {
    const costUsd = input.costCurrency === "USD" ? input.costAmount : input.costAmount / input.dollar;
    return roundUp(costUsd * factor, 1);
  }
  const costArs = input.costCurrency === "USD" ? input.costAmount * input.dollar : input.costAmount;
  return roundUp(costArs * factor, input.rounding);
}

/** Pasa un precio a la moneda de la web (misma lógica de redondeo que computeAutoPrice). */
export function convertForWeb(
  amount: number,
  from: Currency,
  to: Currency,
  dollar: number,
  rounding: number,
): number {
  if (from === to) return amount;
  return to === "USD" ? roundUp(amount / dollar, 1) : roundUp(amount * dollar, rounding);
}

const argentinaDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires",
});

/** ¿Toca el recálculo diario? Compara fechas en hora de Argentina. */
export function isRunDue(lastRunAt: string | null, todayArgentina: string): boolean {
  if (!lastRunAt) return true;
  return argentinaDate.format(new Date(lastRunAt)) !== todayArgentina;
}
