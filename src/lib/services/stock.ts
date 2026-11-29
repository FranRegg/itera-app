import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getTodayExchangeRate, toUsd } from "@/lib/fx/get-rate";
import type { Article, Category, Currency, PurchasePriceHistoryRow, StockMovementType } from "@/lib/supabase/types";

export async function listCategories(): Promise<Category[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return data as Category[];
}

export type ArticleWithCategory = Article & { category: Category | null };

export async function listArticles(params?: { onlyLowStock?: boolean; search?: string }) {
  const supabase = await createClient();
  let query = supabase
    .from("articles")
    .select("*, category:categories(*)")
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (params?.search) {
    query = query.ilike("name", `%${params.search}%`);
  }

  const { data, error } = await query;
  if (error) throw error;

  const articles = data as unknown as ArticleWithCategory[];
  return params?.onlyLowStock
    ? articles.filter((a) => a.stock_actual <= a.stock_minimo)
    : articles;
}

export async function getArticle(id: string): Promise<ArticleWithCategory | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("articles")
    .select("*, category:categories(*)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as ArticleWithCategory | null;
}

export async function getPriceHistory(articleId: string): Promise<PurchasePriceHistoryRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("v_purchase_price_history")
    .select("*")
    .eq("article_id", articleId)
    .order("movement_date", { ascending: true });
  if (error) throw error;
  return data as PurchasePriceHistoryRow[];
}

export type CreateArticleInput = {
  name: string;
  sku?: string | null;
  category_id?: string | null;
  unit?: string;
  stock_minimo?: number;
};

export async function createArticle(input: CreateArticleInput) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("articles")
    .insert({
      name: input.name,
      sku: input.sku || null,
      category_id: input.category_id || null,
      unit: input.unit || "unidad",
      stock_minimo: input.stock_minimo ?? 0,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as Article;
}

export async function updateArticle(id: string, input: Partial<CreateArticleInput>) {
  const supabase = await createClient();
  const { error } = await supabase.from("articles").update(input).eq("id", id);
  if (error) throw error;
}

export async function deactivateArticle(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("articles").update({ is_active: false }).eq("id", id);
  if (error) throw error;
}

/**
 * Registra una compra manual de stock (sin pasar por OCR de factura).
 * Usa la cotización del día salvo que se indique una manual.
 */
export async function registerPurchase(input: {
  article_id: string;
  quantity: number;
  unit_price: number;
  currency: Currency;
  movement_date?: string;
  note?: string;
}) {
  if (input.quantity <= 0) throw new Error("La cantidad debe ser mayor a 0");

  const supabase = await createClient();
  const rate = await getTodayExchangeRate();
  const unit_price_usd = toUsd(input.unit_price, input.currency, rate);

  const { error } = await supabase.from("stock_movements").insert({
    article_id: input.article_id,
    type: "purchase" satisfies StockMovementType,
    quantity_delta: input.quantity,
    unit_price: input.unit_price,
    currency: input.currency,
    exchange_rate: rate.usd_ars_sell,
    unit_price_usd,
    movement_date: input.movement_date || new Date().toISOString().slice(0, 10),
    note: input.note,
  });
  if (error) throw error;
}

/** Ajuste manual de stock (conteo físico, rotura, pérdida, etc). */
export async function adjustStock(input: {
  article_id: string;
  quantity_delta: number;
  note: string;
}) {
  if (input.quantity_delta === 0) throw new Error("El ajuste no puede ser 0");

  const supabase = await createClient();
  const { error } = await supabase.from("stock_movements").insert({
    article_id: input.article_id,
    type: "adjustment" satisfies StockMovementType,
    quantity_delta: input.quantity_delta,
    note: input.note,
    movement_date: new Date().toISOString().slice(0, 10),
  });
  if (error) throw error;
}

export async function listMovements(articleId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("stock_movements")
    .select("*")
    .eq("article_id", articleId)
    .order("movement_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}
