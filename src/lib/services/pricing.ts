import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getTodayPricingDollar } from "@/lib/services/pricing-dollar";
import { computeAutoPrice, effectiveMargin } from "@/lib/pricing/auto-price";
import { publishArticle } from "@/lib/woocommerce/sync";
import type { Currency, PricingRunSummary, PricingSettings } from "@/lib/supabase/types";

export async function getPricingSettings(): Promise<PricingSettings> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pricing_settings")
    .select("*")
    .eq("id", true)
    .single();
  if (error) throw error;
  return data as PricingSettings;
}

export async function updatePricingSettings(input: { blue_offset: number; rounding: number }) {
  const supabase = await createClient();
  const { error } = await supabase.from("pricing_settings").update(input).eq("id", true);
  if (error) throw error;
}

export async function updateCategoryMargin(categoryId: string, marginPct: number | null) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("categories")
    .update({ margin_pct: marginPct })
    .eq("id", categoryId);
  if (error) throw error;
}

type PricingRow = {
  id: string;
  name: string;
  sell_online: boolean;
  sale_price: number | null;
  sale_price_currency: Currency | null;
  last_cost_amount: number | null;
  last_cost_currency: Currency | null;
  margin_pct: number | null;
  web_currency: Currency | null;
  category: { margin_pct: number | null } | null;
};

const PRICING_COLUMNS =
  "id, name, sell_online, sale_price, sale_price_currency, last_cost_amount, last_cost_currency, margin_pct, web_currency, category:categories(margin_pct)";

async function listActiveForPricing(): Promise<PricingRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("articles")
    .select(PRICING_COLUMNS)
    .eq("is_active", true);
  if (error) throw error;
  return data as unknown as PricingRow[];
}

function marginOf(a: PricingRow): number | null {
  const m = effectiveMargin(
    a.margin_pct === null ? null : Number(a.margin_pct),
    a.category?.margin_pct == null ? null : Number(a.category.margin_pct),
  );
  return m;
}

/** Artículos activos con margen pero sin costo: no se les puede calcular precio. */
export async function listArticlesWithoutCost(): Promise<{ id: string; name: string }[]> {
  const rows = await listActiveForPricing();
  return rows
    .filter((a) => a.last_cost_amount === null && marginOf(a) !== null)
    .map((a) => ({ id: a.id, name: a.name }));
}

/** Sube un artículo a WooCommerce y dice si quedó sincronizado (publishArticle no relanza errores). */
async function publishAndCheck(articleId: string): Promise<boolean> {
  try {
    await publishArticle(articleId);
  } catch (err) {
    console.error(`[precios] no se pudo subir ${articleId} a la web:`, err);
    return false;
  }
  const supabase = await createClient();
  const { data } = await supabase
    .from("articles")
    .select("wc_sync_status")
    .eq("id", articleId)
    .single();
  return data?.wc_sync_status === "synced";
}

/**
 * Recalcula el precio de los artículos con margen, guarda los que cambiaron y
 * sube a WooCommerce los que se venden online. Sin blue real del día no cambia nada.
 */
export async function recalculateAutoPrices(): Promise<PricingRunSummary> {
  const supabase = await createClient();
  const summary: PricingRunSummary = {
    ok: false,
    error: null,
    blue_sell: null,
    dollar_used: null,
    recalculated: 0,
    changed: 0,
    published: 0,
    publish_errors: 0,
  };

  const pricing = await getTodayPricingDollar();
  if (pricing === null) {
    summary.error = "No se pudo obtener el dólar blue de hoy: no se cambiaron precios.";
  } else {
    const { dollar } = pricing;
    summary.blue_sell = pricing.blueSell;
    summary.dollar_used = dollar;

    for (const a of await listActiveForPricing()) {
      const margin = marginOf(a);
      if (margin === null) continue;
      const price = computeAutoPrice({
        costAmount: a.last_cost_amount === null ? null : Number(a.last_cost_amount),
        costCurrency: a.last_cost_currency,
        marginPct: margin,
        dollar,
        rounding: pricing.rounding,
        // Precio en la moneda en que la web muestra el producto (USD para los que no tienen "pesos").
        target: a.web_currency ?? "ARS",
      });
      if (price === null) continue;
      summary.recalculated++;

      const target = a.web_currency ?? "ARS";
      const unchanged =
        a.sale_price !== null && Number(a.sale_price) === price && a.sale_price_currency === target;
      if (unchanged) continue;

      const { error } = await supabase
        .from("articles")
        .update({ sale_price: price, sale_price_currency: target })
        .eq("id", a.id);
      if (error) throw error;
      summary.changed++;

      if (a.sell_online) {
        if (await publishAndCheck(a.id)) summary.published++;
        else summary.publish_errors++;
      }
    }
    summary.ok = true;
  }

  const { error: saveError } = await supabase
    .from("pricing_settings")
    .update({ last_run_at: new Date().toISOString(), last_run_summary: summary })
    .eq("id", true);
  if (saveError) throw saveError;
  return summary;
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** Crea las categorías nuevas (por nombre) y asigna cada artículo a la suya. */
export async function applyCategoryAssignments(
  assignments: { articleId: string; category: string }[],
) {
  const supabase = await createClient();
  const { data: existing, error } = await supabase.from("categories").select("id, name");
  if (error) throw error;
  const byName = new Map(
    (existing ?? []).map((c) => [String(c.name).toLowerCase(), String(c.id)]),
  );

  for (const { articleId, category } of assignments) {
    const name = category.trim();
    if (!name) continue;
    let id = byName.get(name.toLowerCase());
    if (!id) {
      const { data: created, error: createError } = await supabase
        .from("categories")
        .insert({ name, slug: slugify(name) })
        .select("id")
        .single();
      if (createError) throw createError;
      id = String(created.id);
      byName.set(name.toLowerCase(), id);
    }
    const { error: assignError } = await supabase
      .from("articles")
      .update({ category_id: id })
      .eq("id", articleId);
    if (assignError) throw assignError;
  }
}
