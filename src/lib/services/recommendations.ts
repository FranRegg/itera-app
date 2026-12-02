import "server-only";
import { createClient } from "@/lib/supabase/server";
import { listAccounts } from "@/lib/services/finance";
import { getTodayExchangeRate } from "@/lib/fx/get-rate";
import { todayInArgentina } from "@/lib/dates";
import { buildArticleStats, priceAlerts, type MovementInput } from "@/lib/recommendations/article-stats";
import { budgetArs, finalizeRecommendation } from "@/lib/recommendations/finalize";
import { ADVISOR_MODEL, advisePurchases } from "@/lib/ai/gemini/purchase-advisor";
import { storePricesByArticle } from "@/lib/services/prices";
import type { AdvisorInput, RecommendationResult } from "@/lib/recommendations/types";

export type SavedRecommendation = {
  id: string;
  generated_at: string;
  model: string;
  output: RecommendationResult;
};

function toNumberOrNull(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

async function loadAdvisorInput(): Promise<AdvisorInput> {
  const supabase = await createClient();
  const today = todayInArgentina();
  const yearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;

  const [articlesRes, movementsRes, jobsRes, accounts, rate, storePrices] = await Promise.all([
    supabase.from("articles").select("id, name, stock_actual").eq("is_active", true).order("name"),
    supabase
      .from("stock_movements")
      .select("article_id, type, quantity_delta, unit_price, currency, unit_price_usd, movement_date")
      .in("type", ["purchase", "job_consumption", "sale", "return"]),
    supabase
      .from("jobs")
      .select("job_date, description")
      .gte("job_date", yearAgo)
      .not("description", "is", null)
      .order("job_date", { ascending: false }),
    listAccounts(),
    getTodayExchangeRate(),
    storePricesByArticle(),
  ]);
  if (articlesRes.error) throw articlesRes.error;
  if (movementsRes.error) throw movementsRes.error;
  if (jobsRes.error) throw jobsRes.error;

  const movements: MovementInput[] = movementsRes.data.map((m) => ({
    article_id: m.article_id,
    type: m.type,
    quantity_delta: Number(m.quantity_delta),
    unit_price: toNumberOrNull(m.unit_price),
    currency: m.currency,
    unit_price_usd: toNumberOrNull(m.unit_price_usd),
    movement_date: m.movement_date,
  }));
  const articles = articlesRes.data.map((a) => ({ ...a, stock_actual: Number(a.stock_actual) }));

  return {
    today,
    budgetArs: budgetArs(accounts),
    // "fallback" es un valor de emergencia, no una cotización real.
    dolarVenta: rate.source === "fallback" ? null : Number(rate.usd_ars_sell),
    articles: buildArticleStats(articles, movements, today).map((s) => ({
      ...s,
      storePrice: storePrices.get(s.id) ?? null,
    })),
    jobs: jobsRes.data.map((j) => ({ date: j.job_date, description: j.description as string })),
  };
}

/** Junta los datos, consulta a Gemini, revisa el resultado y lo guarda. */
export async function generateRecommendation(): Promise<void> {
  const input = await loadAdvisorInput();
  const output = await advisePurchases(input);
  const result = finalizeRecommendation({
    output,
    stats: input.articles,
    budgetArs: input.budgetArs,
    dolarVenta: input.dolarVenta,
    priceAlerts: priceAlerts(input.articles),
  });

  const supabase = await createClient();
  const { error } = await supabase
    .from("ai_recommendations")
    .insert({ input_snapshot: input, output: result, model: ADVISOR_MODEL });
  if (error) throw error;
}

/** Las últimas recomendaciones, de la más nueva a la más vieja. */
export async function listRecommendations(limit = 10): Promise<SavedRecommendation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_recommendations")
    .select("id, generated_at, model, output")
    .order("generated_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data as SavedRecommendation[];
}
