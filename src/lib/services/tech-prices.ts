import "server-only";
import { COMPETITOR_STORES, listCompetitorPrices, listCompetitorReads } from "@/lib/services/competitors";
import { getTodayPricingDollar } from "@/lib/services/pricing-dollar";
import { createClient } from "@/lib/supabase/server";
import { listTechRows } from "@/lib/woocommerce/tech-products";
import { daysSince, STALE_DAYS } from "@/lib/tech-prices/group";
import { lowestMatch, matchOffers } from "@/lib/tech-prices/match";
import type { StoreStatus, TechPanelRow } from "@/components/prices/tech-prices-panel";

export type TechPricesData = {
  rows: TechPanelRow[];
  stores: StoreStatus[];
  dollar: number | null;
  stale: number;
  error: string | null;
};

/** Fecha de la última vez que se marcaron todos los precios como revisados (null si nunca, o sin la migración 0020). */
async function getTechReviewedAt(): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("pricing_settings").select("tech_reviewed_at").eq("id", true).single();
  if (error) {
    console.error("[precios] no se pudo leer la última revisión de tecnología (¿falta la migración 0020?):", error);
    return null;
  }
  return (data as { tech_reviewed_at: string | null }).tech_reviewed_at;
}

/** Marca todos los precios de tecnología como revisados ahora: el contador de días vuelve a cero. */
export async function markTechReviewed(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase
    .from("pricing_settings")
    .update({ tech_reviewed_at: new Date().toISOString() })
    .eq("id", true);
  if (error) throw error;
}

/** Motivo legible de un fallo de WooCommerce (sin datos sensibles), para verlo en producción sin abrir los logs. */
function describeWcError(err: unknown): string {
  const e = err as { message?: string; code?: string; response?: { status?: number; data?: { code?: string; message?: string } } };
  const status = e?.response?.status;
  if (status) {
    const detail = e.response?.data?.message ?? e.response?.data?.code ?? "";
    return `HTTP ${status}${detail ? ` — ${String(detail).slice(0, 200)}` : ""}`;
  }
  return [e?.code, e?.message].filter(Boolean).join(" — ").slice(0, 200) || "error desconocido";
}

/** Todo lo que necesita la pestaña "Tecnología". Si la web falla, devuelve el error sin romper la página. */
export async function getTechPricesData(): Promise<TechPricesData> {
  let reads: Awaited<ReturnType<typeof listCompetitorReads>>;
  let offers: Awaited<ReturnType<typeof listCompetitorPrices>>;
  let dollar: Awaited<ReturnType<typeof getTodayPricingDollar>>;
  let reviewedAt: string | null;
  try {
    [reads, offers, dollar, reviewedAt] = await Promise.all([
      listCompetitorReads(),
      listCompetitorPrices(),
      getTodayPricingDollar().catch(() => null),
      getTechReviewedAt().catch(() => null),
    ]);
  } catch (err) {
    console.error("[precios] no se pudieron leer los precios de la competencia:", err);
    return {
      rows: [],
      stores: [],
      dollar: null,
      stale: 0,
      error: "No se pudieron leer los precios de la competencia. ¿Corriste la migración 0015?",
    };
  }

  const stores: StoreStatus[] = COMPETITOR_STORES.map(({ store, label }) => {
    const r = reads.find((x) => x.store === store);
    const failedLast = !!r?.last_error_at && (!r.last_ok_at || r.last_error_at > r.last_ok_at);
    return { store, label, lastOkAt: r?.last_ok_at ?? null, error: failedLast ? r!.last_error : null };
  });

  let rows: TechPanelRow[] = [];
  let error: string | null = null;
  try {
    const now = new Date();
    rows = (await listTechRows()).map((r) => {
      const matches = matchOffers(r.config, offers);
      return {
        id: `${r.productId}|${r.label}`,
        productId: r.productId,
        productName: r.productName,
        label: r.label,
        price: r.price,
        varies: r.varies,
        simple: r.simple,
        colors: r.colors,
        days: Math.min(daysSince(r.lastModified, now), reviewedAt ? daysSince(reviewedAt, now) : Infinity),
        matches,
        lowest: lowestMatch(matches),
      };
    });
  } catch (err) {
    console.error("[precios] no se pudieron leer los productos de tecnología:", err);
    error = `No se pudieron leer los productos de la web (WooCommerce): ${describeWcError(err)}`;
  }

  return {
    rows,
    stores,
    dollar: dollar?.dollar ?? null,
    stale: rows.filter((r) => r.days > STALE_DAYS).length,
    error,
  };
}
