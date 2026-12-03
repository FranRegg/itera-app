import "server-only";
import { getArticle } from "@/lib/services/stock";
import { getPublicImageUrl, setSyncResult, setWebCurrency } from "@/lib/services/online-sale";
import { getTodayPricingDollar } from "@/lib/services/pricing-dollar";
import { convertForWeb } from "@/lib/pricing/auto-price";
import type { Currency } from "@/lib/supabase/types";
import { getWooCommerceClient } from "./client";
import { buildProductPayload } from "./payload";
import { determineSyncPlan, isPesosProduct, PESOS_TAG_SLUG } from "./sync-plan";

/**
 * Publica el artículo en WooCommerce. El tema de la web muestra en pesos los productos con
 * la etiqueta "pesos" y en USD el resto: el precio se manda en la moneda de cada producto,
 * convirtiendo con el dólar de precios (blue + ajuste) si hace falta.
 * Solo crea productos nuevos con allowCreate (si no, pide vincular para no duplicar).
 */
export async function publishArticle(
  articleId: string,
  options: { allowCreate?: boolean } = {},
): Promise<void> {
  const article = await getArticle(articleId);
  if (!article) throw new Error(`Artículo ${articleId} no encontrado`);
  if (!article.sale_price || !article.sale_price_currency) {
    throw new Error("El artículo no tiene precio de venta cargado");
  }

  try {
    const client = getWooCommerceClient();

    let wcMatchId: number | null = null;
    if (!article.woocommerce_product_id && article.sku) {
      const { data } = await client.get("products", { sku: article.sku });
      const matches = data as Array<{ id: number }>;
      wcMatchId = matches[0]?.id ?? null;
    }

    const plan = determineSyncPlan({
      woocommerce_product_id: article.woocommerce_product_id,
      wcMatchId,
      allowCreate: options.allowCreate,
    });

    if (plan.action === "needs_link") {
      await setSyncResult(articleId, {
        status: "error",
        message:
          "No está vinculado con un producto de la web: vinculalo o marcá \"Crear como producto nuevo\".",
      });
      return;
    }

    // Moneda en que la web muestra el producto. Los nuevos se crean en pesos.
    let webCurrency: Currency = "ARS";
    if (plan.action === "update") {
      const { data: current } = await client.get(`products/${plan.productId}`);
      webCurrency = isPesosProduct((current as { tags: { slug: string }[] }).tags) ? "ARS" : "USD";
    }

    let price = Number(article.sale_price);
    if (article.sale_price_currency !== webCurrency) {
      const pricing = await getTodayPricingDollar();
      if (!pricing) {
        await setSyncResult(articleId, {
          status: "error",
          message: "No se pudo obtener el dólar blue de hoy para convertir el precio: no se subió.",
        });
        return;
      }
      price = convertForWeb(price, article.sale_price_currency, webCurrency, pricing.dollar, pricing.rounding);
    }

    const payload = buildProductPayload(
      {
        name: article.name,
        sku: article.sku,
        sale_price: price,
        description: article.description,
        wc_category_id: article.wc_category_id,
        image_url: article.image_path ? getPublicImageUrl(article.image_path) : null,
      },
      plan.action === "update" ? "update" : "create",
    );

    let productId: number;
    if (plan.action === "update") {
      await client.put(`products/${plan.productId}`, payload);
      productId = plan.productId;
    } else {
      const { data: tags } = await client.get("products/tags", { slug: PESOS_TAG_SLUG });
      const pesosTag = (tags as { id: number }[])[0];
      if (!pesosTag) throw new Error('No existe la etiqueta "pesos" en la web');
      const { data } = await client.post("products", { ...payload, tags: [{ id: pesosTag.id }] });
      productId = (data as { id: number }).id;
    }

    await setWebCurrency(articleId, webCurrency);
    await setSyncResult(articleId, { status: "synced", woocommerce_product_id: productId });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error desconocido";
    await setSyncResult(articleId, { status: "error", message });
  }
}
