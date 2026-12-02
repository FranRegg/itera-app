"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  adjustStock,
  createArticle,
  deactivateArticle,
  registerPurchase,
  updateArticle,
} from "@/lib/services/stock";
import { updateOnlineSaleSettings, uploadArticleImage } from "@/lib/services/online-sale";
import { publishArticle } from "@/lib/woocommerce/sync";

export async function createArticleAction(formData: FormData) {
  const name = String(formData.get("name") || "").trim();
  if (!name) throw new Error("El nombre es obligatorio");

  const article = await createArticle({
    name,
    sku: (formData.get("sku") as string) || null,
    category_id: (formData.get("category_id") as string) || null,
    unit: (formData.get("unit") as string) || "unidad",
    stock_minimo: Number(formData.get("stock_minimo") || 0),
  });

  revalidatePath("/stock");
  redirect(`/stock/${article.id}`);
}

export async function updateArticleAction(id: string, formData: FormData) {
  await updateArticle(id, {
    name: String(formData.get("name") || "").trim(),
    sku: (formData.get("sku") as string) || null,
    category_id: (formData.get("category_id") as string) || null,
    unit: (formData.get("unit") as string) || "unidad",
    stock_minimo: Number(formData.get("stock_minimo") || 0),
  });
  revalidatePath(`/stock/${id}`);
  revalidatePath("/stock");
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

  await updateOnlineSaleSettings(articleId, {
    sell_online,
    sale_price,
    sale_price_currency: sale_price ? (formData.get("sale_price_currency") as "ARS" | "USD") : null,
    description: (formData.get("description") as string) || null,
    wc_category_id: formData.get("wc_category_id") ? Number(formData.get("wc_category_id")) : null,
  });

  const image = formData.get("image") as File | null;
  if (image && image.size > 0) {
    await uploadArticleImage(articleId, image);
  }

  if (sell_online) {
    await publishArticle(articleId);
  }

  revalidatePath(`/stock/${articleId}`);
}

export async function retrySyncAction(articleId: string) {
  await publishArticle(articleId);
  revalidatePath(`/stock/${articleId}`);
}
