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
  redirect("/stock");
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
