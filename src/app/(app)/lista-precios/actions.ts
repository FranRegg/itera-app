"use server";

import { readPriceList } from "@/lib/ai/gemini/read-price-list";
import { listCompetitorPrices } from "@/lib/services/competitors";
import { getTodayPricingDollar } from "@/lib/services/pricing-dollar";
import type { PriceListItem } from "@/lib/price-list/items";
import type { ListKind } from "@/lib/price-list/story";
import type { CompetitorStore } from "@/lib/supabase/types";

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

export type CompetitorOfferLite = { store: CompetitorStore; key: string; name: string; price_usd: number };

export type ReadPriceListResult =
  | {
      ok: true;
      items: PriceListItem[];
      offers: CompetitorOfferLite[];
      dollar: number | null;
      blueSell: number | null;
      rounding: number;
    }
  | { ok: false; error: string };

/** Lee la foto de la lista con IA y trae la competencia (usados o nuevos, según la lista) y el dólar de precios. */
export async function readPriceListAction(formData: FormData): Promise<ReadPriceListResult> {
  const file = formData.get("image");
  const kind: ListKind = formData.get("kind") === "new" ? "new" : "used";
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Elegí una imagen de la lista." };
  if (!TYPES.includes(file.type)) return { ok: false, error: "La imagen tiene que ser JPG, PNG o WebP." };
  if (file.size > MAX_BYTES) return { ok: false, error: "La imagen pesa más de 10 MB." };

  try {
    const data = Buffer.from(await file.arrayBuffer()).toString("base64");
    const [items, offers, pricing] = await Promise.all([
      readPriceList({ mimeType: file.type, data }),
      listCompetitorPrices(kind).catch((err) => {
        console.error("[lista-precios] no se pudo leer la competencia:", err);
        return [];
      }),
      getTodayPricingDollar().catch(() => null),
    ]);
    if (items.length === 0) return { ok: false, error: "No encontré equipos con precio en la imagen." };
    return {
      ok: true,
      items,
      offers: offers.map((o) => ({ store: o.store, key: o.key, name: o.name, price_usd: o.price_usd })),
      dollar: pricing?.dollar ?? null,
      blueSell: pricing?.blueSell ?? null,
      rounding: pricing?.rounding ?? 1000,
    };
  } catch (err) {
    console.error("[lista-precios] falló la lectura:", err);
    return { ok: false, error: err instanceof Error ? err.message : "No se pudo leer la imagen." };
  }
}
