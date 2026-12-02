"use server";

import { revalidatePath } from "next/cache";
import { addSource, checkAllSources, deleteSource, linkProduct } from "@/lib/services/prices";
import { normalizeSourceUrl } from "@/lib/prices/html";
import type { PriceSourceKind } from "@/lib/supabase/types";

export async function addSourceAction(input: {
  url: string;
  kind: PriceSourceKind;
  articleId: string | null;
}): Promise<{ error: string | null }> {
  const url = normalizeSourceUrl(input.url);
  if (!url) return { error: "Pegá un link válido (por ejemplo https://www.uniontools.com.ar/...)." };
  if (input.kind !== "product" && input.kind !== "list") return { error: "Elegí el tipo de link." };

  let result: { error: string | null };
  try {
    result = await addSource({ url, kind: input.kind, articleId: input.kind === "product" ? input.articleId : null });
  } catch (err) {
    console.error("[precios] no se pudo agregar el link:", err);
    return { error: "No se pudo agregar el link. Probá de nuevo." };
  }
  revalidatePath("/precios");
  return result;
}

export async function checkPricesAction(): Promise<{ error: string | null; failed: number }> {
  try {
    const { failed } = await checkAllSources();
    revalidatePath("/precios");
    return { error: null, failed };
  } catch (err) {
    console.error("[precios] no se pudo revisar:", err);
    return { error: "No se pudieron revisar los precios. Probá de nuevo.", failed: 0 };
  }
}

export async function linkProductAction(productId: string, articleId: string | null): Promise<void> {
  await linkProduct(productId, articleId);
  revalidatePath("/precios");
}

export async function deleteSourceAction(id: string): Promise<void> {
  await deleteSource(id);
  revalidatePath("/precios");
}
