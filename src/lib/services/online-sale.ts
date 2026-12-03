import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Currency } from "@/lib/supabase/types";

export type OnlineSaleInput = {
  sell_online: boolean;
  sale_price: number | null;
  sale_price_currency: Currency | null;
  description: string | null;
  wc_category_id: number | null;
  margin_pct: number | null;
};

export async function updateOnlineSaleSettings(articleId: string, input: Partial<OnlineSaleInput>) {
  const supabase = await createClient();
  const { error } = await supabase.from("articles").update(input).eq("id", articleId);
  if (error) throw error;
}

export async function saveArticleImagePath(articleId: string, imagePath: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("articles")
    .update({ image_path: imagePath })
    .eq("id", articleId);
  if (error) throw error;
}

export function getPublicImageUrl(imagePath: string): string {
  // Construida a mano (no hace falta un cliente autenticado) a partir de
  // NEXT_PUBLIC_SUPABASE_URL — mismo patrón que usa el SDK internamente
  // para buckets públicos.
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return `${base}/storage/v1/object/public/product-images/${imagePath}`;
}

export async function uploadArticleImage(articleId: string, file: File): Promise<string> {
  const supabase = await createClient();
  const path = `articles/${articleId}/${Date.now()}-${file.name}`;
  const { error } = await supabase.storage.from("product-images").upload(path, file, {
    upsert: true,
  });
  if (error) throw error;
  await saveArticleImagePath(articleId, path);
  return path;
}

export async function setSyncResult(
  articleId: string,
  result:
    | { status: "synced"; woocommerce_product_id: number }
    | { status: "error"; message: string }
) {
  const supabase = await createClient();
  const update =
    result.status === "synced"
      ? {
          wc_sync_status: "synced" as const,
          wc_sync_error: null,
          wc_last_synced_at: new Date().toISOString(),
          woocommerce_product_id: result.woocommerce_product_id,
        }
      : { wc_sync_status: "error" as const, wc_sync_error: result.message };

  const { error } = await supabase.from("articles").update(update).eq("id", articleId);
  if (error) throw error;
}

/** Guarda el vínculo con un producto existente de la web (lo elige el usuario). */
export async function linkWcProduct(articleId: string, productId: number) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("articles")
    .update({ woocommerce_product_id: productId, wc_sync_status: "pending", wc_sync_error: null })
    .eq("id", articleId);
  if (error) throw error;
}

/** Guarda en qué moneda muestra la web este producto (según la etiqueta "pesos"). */
export async function setWebCurrency(articleId: string, currency: Currency) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("articles")
    .update({ web_currency: currency })
    .eq("id", articleId);
  if (error) throw error;
}
