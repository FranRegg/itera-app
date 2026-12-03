import { configKey, sameConfig, type TechConfig } from "./normalize";
import type { CompetitorStore } from "@/lib/supabase/types";

export type StoredOffer = {
  store: CompetitorStore;
  key: string;
  screen: string | null;
  ram_gb: number | null;
  name: string;
  price_usd: number;
};

export type StoreMatch = { name: string; priceUsd: number };

/** Para cada tienda, la oferta más barata de la misma configuración (o nada). */
export function matchOffers(
  config: TechConfig,
  offers: StoredOffer[],
): Partial<Record<CompetitorStore, StoreMatch>> {
  const key = configKey(config);
  const result: Partial<Record<CompetitorStore, StoreMatch>> = {};
  for (const o of offers) {
    if (o.key !== key) continue;
    const [family, ...rest] = o.key.split("|");
    const storage = Number(rest.pop());
    const theirs: TechConfig = {
      family: family as TechConfig["family"],
      model: rest.join("|"),
      storageGb: storage,
      screen: o.screen,
      ramGb: o.ram_gb,
    };
    if (!sameConfig(config, theirs)) continue;
    const current = result[o.store];
    if (!current || o.price_usd < current.priceUsd) {
      result[o.store] = { name: o.name, priceUsd: o.price_usd };
    }
  }
  return result;
}

/** El precio más bajo entre las tiendas, o null si ninguna tiene la configuración. */
export function lowestMatch(matches: Partial<Record<CompetitorStore, StoreMatch>>): number | null {
  const prices = Object.values(matches).map((m) => m.priceUsd);
  return prices.length ? Math.min(...prices) : null;
}
