"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  adjustStock,
  createArticle,
  deactivateArticle,
  getArticle,
  registerPurchase,
  updateArticle,
} from "@/lib/services/stock";
import {
  linkWcProduct,
  setWebCurrency,
  updateOnlineSaleSettings,
  uploadArticleImage,
} from "@/lib/services/online-sale";
import { getWcProductCurrency, searchWcProducts } from "@/lib/woocommerce/search";
import { publishArticle } from "@/lib/woocommerce/sync";
import { recalculateAutoPrices } from "@/lib/services/pricing";
import { parseInitialPurchase } from "@/lib/stock/initial-purchase";

export async function createArticleAction(formData: FormData) {
  const name = String(formData.get("name") || "").trim();
  if (!name) throw new Error("El nombre es obligatorio");
  // Validar la compra antes de crear nada, para no dejar un artículo a medias.
  const purchase = parseInitialPurchase({
    quantity: String(formData.get("quantity") ?? ""),
    unitPrice: String(formData.get("unit_price") ?? ""),
    currency: String(formData.get("currency") ?? "ARS"),
  });

  const article = await createArticle({
    name,
    sku: (formData.get("sku") as string) || null,
    category_id: (formData.get("category_id") as string) || null,
    unit: "unidad",
    stock_minimo: Number(formData.get("stock_minimo") || 0),
  });

  if (purchase) {
    await registerPurchase({ article_id: article.id, ...purchase, note: "Compra inicial al dar de alta" });
    // Con costo nuevo, si la categoría tiene margen, el artículo ya sale con precio de venta.
    await recalculateAutoPrices().catch((err) => {
      console.error("[stock] falló el recálculo de precios tras el alta:", err);
    });
  }

  revalidatePath("/stock");
  redirect(`/stock/${article.id}`);
}

export async function updateArticleAction(
  id: string,
  formData: FormData,
): Promise<{ error: string | null }> {
  const name = String(formData.get("name") || "").trim();
  if (!name) return { error: "El nombre es obligatorio." };
  const stock_minimo = Number(formData.get("stock_minimo") || 0);
  if (!Number.isFinite(stock_minimo) || stock_minimo < 0) {
    return { error: "El stock mínimo tiene que ser un número mayor o igual a 0." };
  }
  const category_id = (formData.get("category_id") as string) || null;

  const previous = await getArticle(id);
  if (!previous) return { error: "El artículo no existe." };

  try {
    await updateArticle(id, {
      name,
      sku: String(formData.get("sku") || "").trim() || null,
      category_id,
      stock_minimo,
    });
  } catch (err) {
    // 23505 = unique_violation: el SKU es único, incluso contra artículos borrados.
    if ((err as { code?: string }).code === "23505") {
      return { error: "Ya hay otro artículo con ese SKU (puede ser uno borrado)." };
    }
    throw err;
  }

  if (previous.category_id !== category_id) {
    // Otra categoría puede tener otro margen: actualizar el precio automático.
    await recalculateAutoPrices().catch((err) => {
      console.error("[stock] falló el recálculo de precios tras cambiar la categoría:", err);
    });
  }

  revalidatePath(`/stock/${id}`);
  revalidatePath("/stock");
  return { error: null };
}

export async function deactivateArticleAction(id: string) {
  await deactivateArticle(id);
  revalidatePath("/stock");
  revalidatePath(`/stock/${id}`);
}

export async function registerPurchaseAction(articleId: string, formData: FormData) {
  await registerPurchase({
    article_id: articleId,
    quantity: Number(formData.get("quantity")),
    unit_price: Number(formData.get("unit_price")),
    currency: formData.get("currency") as "ARS" | "USD",
    movement_date: (formData.get("movement_date") as string) || undefined,
    note: (formData.get("note") as string) || undefined,
  });
  // Cambió el último costo: actualizar el precio automático (si tiene margen).
  await recalculateAutoPrices().catch((err) => {
    console.error("[stock] falló el recálculo de precios tras la compra:", err);
  });
  revalidatePath(`/stock/${articleId}`);
  revalidatePath("/stock");
}

export async function adjustStockAction(articleId: string, formData: FormData) {
  await adjustStock({
    article_id: articleId,
    quantity_delta: Number(formData.get("quantity_delta")),
    note: String(formData.get("note") || "Ajuste manual"),
  });
  revalidatePath(`/stock/${articleId}`);
  revalidatePath("/stock");
}

export async function saveOnlineSaleAction(articleId: string, formData: FormData) {
  const sell_online = formData.get("sell_online") === "on";
  const sale_price = formData.get("sale_price")
    ? Number(formData.get("sale_price"))
    : null;

  const marginText = String(formData.get("margin_pct") ?? "").trim().replace(",", ".");
  const margin_pct = marginText === "" ? null : Number(marginText);
  if (margin_pct !== null && (!Number.isFinite(margin_pct) || margin_pct < 0)) {
    throw new Error("El margen tiene que ser un número mayor o igual a 0");
  }
  // Con margen (propio o de la categoría) el precio lo calcula el recálculo: no se pisa con el formulario.
  const autoPriced = formData.get("auto_priced") === "1" || margin_pct !== null;

  await updateOnlineSaleSettings(articleId, {
    sell_online,
    margin_pct,
    ...(autoPriced
      ? {}
      : {
          sale_price,
          sale_price_currency: sale_price ? (formData.get("sale_price_currency") as "ARS" | "USD") : null,
        }),
    description: (formData.get("description") as string) || null,
    wc_category_id: formData.get("wc_category_id") ? Number(formData.get("wc_category_id")) : null,
  });

  const image = formData.get("image") as File | null;
  if (image && image.size > 0) {
    await uploadArticleImage(articleId, image);
  }

  if (autoPriced) {
    await recalculateAutoPrices();
  }
  if (sell_online) {
    await publishArticle(articleId, { allowCreate: formData.get("create_new") === "on" });
  }

  revalidatePath(`/stock/${articleId}`);
}

export async function retrySyncAction(articleId: string) {
  await publishArticle(articleId);
  revalidatePath(`/stock/${articleId}`);
}

export async function searchWcProductsAction(query: string) {
  return searchWcProducts(query);
}

/** Vincula con un producto existente de la web y, si se vende online con precio, le sube el precio. */
export async function linkWcProductAction(articleId: string, productId: number) {
  await linkWcProduct(articleId, productId);
  await setWebCurrency(articleId, await getWcProductCurrency(productId));
  // El precio automático depende de la moneda de la web: recalcular antes de publicar.
  await recalculateAutoPrices();
  const article = await getArticle(articleId);
  if (article?.sell_online && article.sale_price) {
    await publishArticle(articleId);
  }
  revalidatePath(`/stock/${articleId}`);
}
