import type { Currency } from "@/lib/supabase/types";

const DAY_MS = 24 * 60 * 60 * 1000;

export type ReadingDiff = { kind: "new" } | { kind: "same" } | { kind: "changed"; previousPrice: number | null };

/** Compara la lectura nueva con lo guardado. Si cambió la moneda, no hay anterior comparable. */
export function diffReading(
  existing: { current_price: number; currency: Currency } | null,
  reading: { price: number; currency: Currency }
): ReadingDiff {
  if (!existing) return { kind: "new" };
  if (existing.currency !== reading.currency) return { kind: "changed", previousPrice: null };
  if (existing.current_price === reading.price) return { kind: "same" };
  return { kind: "changed", previousPrice: existing.current_price };
}

export function changePct(previous: number, current: number): number {
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** Productos que subieron de precio en los últimos 7 días, de mayor a menor suba. */
export function priceIncreases<
  T extends { current_price: number; previous_price: number | null; price_changed_at: string | null },
>(products: T[], nowMs: number = Date.now()): (T & { changePct: number })[] {
  return products
    .filter(
      (p) =>
        p.previous_price !== null &&
        p.previous_price > 0 &&
        p.current_price > p.previous_price &&
        p.price_changed_at !== null &&
        nowMs - Date.parse(p.price_changed_at) <= 7 * DAY_MS
    )
    .map((p) => ({ ...p, changePct: changePct(p.previous_price as number, p.current_price) }))
    .sort((a, b) => b.changePct - a.changePct);
}

/** True si algún link nunca se revisó o su última revisión tiene más de un día. */
export function isCheckDue(lastChecks: (string | null)[], nowMs: number = Date.now()): boolean {
  return lastChecks.some((c) => c === null || nowMs - Date.parse(c) > DAY_MS);
}

/** En un listado: ¿el producto apareció en la última revisión del link? */
export function wasSeenInLastCheck(lastSeenAt: string, lastCheckedAt: string | null): boolean {
  return lastCheckedAt === null || Date.parse(lastSeenAt) >= Date.parse(lastCheckedAt);
}

/** Precio de tienda por artículo: el más barato; entre monedas distintas, se prefiere pesos. */
export function cheapestByArticle(
  products: { article_id: string | null; current_price: number; currency: Currency }[]
): Map<string, { amount: number; currency: Currency }> {
  const result = new Map<string, { amount: number; currency: Currency }>();
  for (const p of products) {
    if (!p.article_id) continue;
    const best = result.get(p.article_id);
    const better =
      !best || (p.currency === best.currency ? p.current_price < best.amount : p.currency === "ARS");
    if (better) result.set(p.article_id, { amount: p.current_price, currency: p.currency });
  }
  return result;
}
