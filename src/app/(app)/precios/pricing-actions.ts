"use server";

import { revalidatePath } from "next/cache";
import {
  applyCategoryAssignments,
  getPricingSettings,
  recalculateAutoPrices,
  updateCategoryMargin,
  updatePricingSettings,
} from "@/lib/services/pricing";
import { listArticles, listCategories } from "@/lib/services/stock";
import { suggestCategories } from "@/lib/ai/gemini/suggest-categories";
import { isRunDue } from "@/lib/pricing/auto-price";
import { todayInArgentina } from "@/lib/dates";
import type { PricingRunSummary } from "@/lib/supabase/types";

function revalidateAll() {
  revalidatePath("/precios");
  revalidatePath("/stock", "layout");
}

export async function recalculatePricesAction(): Promise<PricingRunSummary> {
  const summary = await recalculateAutoPrices();
  revalidateAll();
  return summary;
}

/** Para el runner del layout: solo corre si hoy todavía no corrió. */
export async function runDailyPricesAction(): Promise<PricingRunSummary | null> {
  const settings = await getPricingSettings();
  if (!isRunDue(settings.last_run_at, todayInArgentina())) return null;
  return recalculatePricesAction();
}

function parseMargin(value: FormDataEntryValue | null): number | null {
  const text = String(value ?? "").trim().replace(",", ".");
  if (text === "") return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error("El margen tiene que ser un número mayor o igual a 0");
  }
  return n;
}

export async function saveMarginsAction(formData: FormData): Promise<PricingRunSummary> {
  const offset = Number(formData.get("blue_offset"));
  const rounding = Number(formData.get("rounding"));
  if (!Number.isFinite(offset) || offset < 0) throw new Error("Ajuste del dólar inválido");
  if (!Number.isFinite(rounding) || rounding <= 0) throw new Error("Redondeo inválido");

  // Validar todo antes de guardar nada.
  const margins: [string, number | null][] = [];
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("margin:")) margins.push([key.slice("margin:".length), parseMargin(value)]);
  }

  await updatePricingSettings({ blue_offset: offset, rounding });
  for (const [categoryId, margin] of margins) await updateCategoryMargin(categoryId, margin);
  return recalculatePricesAction();
}

export async function suggestCategoriesAction(): Promise<
  { articleId: string; name: string; category: string }[]
> {
  const [articles, categories] = await Promise.all([listArticles(), listCategories()]);
  const pending = articles.filter((a) => a.category_id === null);
  const suggested = await suggestCategories(
    pending.map((a) => a.name),
    categories.map((c) => c.name),
  );
  return pending.map((a, i) => ({ articleId: a.id, name: a.name, category: suggested[i] }));
}

export async function applyCategoriesAction(
  assignments: { articleId: string; category: string }[],
) {
  await applyCategoryAssignments(assignments);
  revalidateAll();
}
