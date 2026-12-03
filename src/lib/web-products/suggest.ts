import { normalizeModel, parseStorageGb, type TechConfig, type TechFamily } from "../tech-prices/normalize";
import { lowestMatch, matchOffers, type StoreMatch, type StoredOffer } from "../tech-prices/match";
import type { CompetitorStore } from "../supabase/types";
import { configId, draftConfigs, type ProductDraft } from "./draft";

export type PriceSuggestion = {
  lowest: number | null;
  matches: Partial<Record<CompetitorStore, StoreMatch>>;
};

/** Precio sugerido por configuración: el más bajo de la competencia (datos de la etapa 2). */
export function suggestPrices(draft: ProductDraft, offers: StoredOffer[]): Record<string, PriceSuggestion> {
  const { model, screen: nameScreen } = normalizeModel(draft.family, draft.name);
  const result: Record<string, PriceSuggestion> = {};
  for (const c of draftConfigs(draft)) {
    const config: TechConfig = {
      family: draft.family,
      model,
      storageGb: parseStorageGb(c.storage) ?? 0,
      screen: c.screen ?? nameScreen,
      ramGb: c.ram ? Number(c.ram) : null,
    };
    const matches = matchOffers(config, offers);
    result[configId(c)] = { lowest: lowestMatch(matches), matches };
  }
  return result;
}

/** ¿Ya hay en la web un producto con el mismo modelo (y pantalla, si los dos la dicen)? */
export function findDuplicate(
  draft: ProductDraft,
  existing: { id: number; name: string; family: TechFamily }[],
): { id: number; name: string } | null {
  const mine = normalizeModel(draft.family, draft.name);
  for (const p of existing) {
    if (p.family !== draft.family) continue;
    const theirs = normalizeModel(p.family, p.name);
    if (theirs.model !== mine.model) continue;
    if (theirs.screen && mine.screen && theirs.screen !== mine.screen) continue;
    return { id: p.id, name: p.name };
  }
  return null;
}
