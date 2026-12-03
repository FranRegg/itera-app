import "server-only";
import { getArticle } from "@/lib/services/stock";
import { getPublicImageUrl, setSyncResult } from "@/lib/services/online-sale";
import { getTodayExchangeRate } from "@/lib/fx/get-rate";
import { getWooCommerceClient } from "./client";
import { buildProductPayload } from "./payload";
import { determineSyncPlan, isPesosProduct, PESOS_TAG_SLUG } from "./sync-plan";

/** Convierte a la moneda nativa de la tienda (ARS) si el precio se cargó en USD. */
async function priceInStoreCurrency(amount: number, currency: "ARS" | "USD") {
  if (currency === "ARS") return amount;
  const rate = await getTodayExchangeRate();
  return amount * rate.usd_ars_sell;
}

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
    const salePriceArs = await priceInStoreCurrency(
      article.sale_price,
      article.sale_price_currency
    );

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

    const payload = buildProductPayload(
      {
        name: article.name,
        sku: article.sku,
        sale_price: salePriceArs,
        description: article.description,
        wc_category_id: article.wc_category_id,
        image_url: article.image_path ? getPublicImageUrl(article.image_path) : null,
      },
      plan.action === "update" ? "update" : "create",
    );

    let productId: number;
    if (plan.action === "update") {
      // La app maneja precios en pesos: solo se tocan productos que la web muestra en pesos.
      const { data: current } = await client.get(`products/${plan.productId}`);
      if (!isPesosProduct((current as { tags: { slug: string }[] }).tags)) {
        await setSyncResult(articleId, {
          status: "error",
          message:
            "En la web este producto se muestra en dólares (no tiene la etiqueta \"pesos\"): no se cambió el precio.",
        });
        return;
      }
      await client.put(`products/${plan.productId}`, payload);
      productId = plan.productId;
    } else {
      const { data: tags } = await client.get("products/tags", { slug: PESOS_TAG_SLUG });
      const pesosTag = (tags as { id: number }[])[0];
      if (!pesosTag) throw new Error('No existe la etiqueta "pesos" en la web');
      const { data } = await client.post("products", { ...payload, tags: [{ id: pesosTag.id }] });
      productId = (data as { id: number }).id;
    }

    await setSyncResult(articleId, { status: "synced", woocommerce_product_id: productId });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error desconocido";
    await setSyncResult(articleId, { status: "error", message });
  }
}
