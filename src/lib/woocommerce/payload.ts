export type ArticleForSync = {
  name: string;
  sku: string | null;
  sale_price: number;
  description: string | null;
  wc_category_id: number | null;
  image_url: string | null;
};

export type WcProductPayload = {
  name?: string;
  sku?: string;
  regular_price: string;
  description?: string;
  categories?: { id: number }[];
  images?: { src: string }[];
};

/**
 * En "update" no se manda el nombre: el producto de la web puede tener uno propio
 * (vinculado a mano) y no hay que pisarlo. Lo vacío tampoco se manda, así no se borra.
 */
export function buildProductPayload(
  article: ArticleForSync,
  mode: "create" | "update" = "create",
): WcProductPayload {
  const payload: WcProductPayload = {
    regular_price: String(Math.round(article.sale_price)),
  };
  if (mode === "create") payload.name = article.name;

  if (article.sku) payload.sku = article.sku;
  if (article.description) payload.description = article.description;
  if (article.wc_category_id) payload.categories = [{ id: article.wc_category_id }];
  if (article.image_url) payload.images = [{ src: article.image_url }];

  return payload;
}
