import { configKey, normalizeModel, parseStorageGb } from "../tech-prices/normalize";
import type { CompetitorStore } from "@/lib/supabase/types";

export const MIN_MARKUP = 20;
export const MAX_MARKUP = 30;
export const DEFAULT_MARKUP = 25;
export const BELOW_COMPETITOR = 10;

/**
 * Precio de venta en USD: 10 por debajo de la competencia más barata, dentro de
 * [costo + 20, costo + 30]. Sin competencia, costo + 25. Redondeado a la decena.
 */
export function suggestPrice(costUsd: number, competitorLowest: number | null): number {
  const min = costUsd + MIN_MARKUP;
  const max = costUsd + MAX_MARKUP;
  if (competitorLowest === null) {
    const near = Math.round((costUsd + DEFAULT_MARKUP) / 10) * 10;
    return Math.min(Math.max(near, min), max);
  }
  const target = Math.min(Math.max(competitorLowest - BELOW_COMPETITOR, min), max);
  const down = Math.floor(target / 10) * 10;
  return down >= min ? down : target;
}

/** Pesos: precio × dólar de precios, redondeado hacia arriba. */
export function arsPrice(usd: number, dollar: number, rounding = 1000): number {
  return Math.ceil((usd * dollar) / rounding - 1e-9) * rounding;
}

type Offer = { store: CompetitorStore; key: string; name: string; price_usd: number };

/** Oferta más barata de la competencia con el mismo modelo y almacenamiento (solo iPhone). */
export function competitorForItem(
  item: { model: string; storage: string | null },
  offers: Offer[],
): { store: CompetitorStore; name: string; priceUsd: number } | null {
  const storageGb = parseStorageGb(item.storage ?? "");
  if (!/iphone/i.test(item.model) || storageGb === null) return null;
  const key = configKey({ family: "iphone", model: normalizeModel("iphone", item.model).model, storageGb });
  let best: Offer | null = null;
  for (const o of offers) if (o.key === key && (!best || o.price_usd < best.price_usd)) best = o;
  return best ? { store: best.store, name: best.name, priceUsd: best.price_usd } : null;
}
