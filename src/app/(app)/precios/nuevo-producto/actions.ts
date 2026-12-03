"use server";

import { revalidatePath } from "next/cache";
import { researchProduct, SearchUnavailableError, structureProduct, type ResearchSource } from "@/lib/ai/gemini/product-research";
import { suggestPhotoColors } from "@/lib/ai/gemini/photo-colors";
import { listCompetitorPrices } from "@/lib/services/competitors";
import { createWebProduct, isOurPhotoUrl, uploadProductPhoto } from "@/lib/services/new-product";
import { listWebTechProducts } from "@/lib/woocommerce/tech-products";
import { parseDraft, type ProductDraft } from "@/lib/web-products/draft";
import { findDuplicate } from "@/lib/web-products/suggest";
import { MAX_PHOTOS } from "@/lib/web-products/images";
import type { PhotoRef } from "@/lib/web-products/payload";
import type { StoredOffer } from "@/lib/tech-prices/match";

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

export type ResearchResult =
  | {
      ok: true;
      draft: ProductDraft;
      sources: ResearchSource[];
      duplicate: { id: number; name: string } | null;
      offers: StoredOffer[];
    }
  | { ok: false; error: string; needsLink?: boolean };

export async function researchProductAction(model: string, link: string): Promise<ResearchResult> {
  const name = model.trim();
  if (!name) return { ok: false, error: "Escribí el modelo (ej. iPhone 18 Pro Max)" };
  const url = link.trim() || null;
  if (url && !/^https?:\/\/\S+$/i.test(url)) return { ok: false, error: "El link tiene que empezar con http:// o https://" };

  try {
    const [{ report, sources }, existing, offers] = await Promise.all([
      researchProduct(name, url),
      listWebTechProducts().catch(() => []),
      listCompetitorPrices().catch(() => []),
    ]);
    const draft = await structureProduct(name, report);
    return { ok: true, draft, sources, duplicate: findDuplicate(draft, existing), offers };
  } catch (err) {
    if (err instanceof SearchUnavailableError) return { ok: false, error: err.message, needsLink: true };
    console.error("[nuevo-producto] falló la búsqueda:", err);
    return { ok: false, error: message(err, "No se pudieron buscar los datos del producto") };
  }
}

/** Una foto por llamada (cada una hasta 10 MB): la encuadra y la sube. */
export async function uploadPhotoAction(formData: FormData): Promise<{ url: string } | { error: string }> {
  const file = formData.get("photo");
  const batchId = String(formData.get("batch") ?? "");
  if (!(file instanceof File) || !batchId) return { error: "No llegó la foto" };
  try {
    return { url: await uploadProductPhoto(batchId, file) };
  } catch (err) {
    console.error("[nuevo-producto] falló la subida de una foto:", err);
    return { error: message(err, `No se pudo procesar ${file.name}`) };
  }
}

/** Sugerencia de color por foto (las fotos ya subidas, livianas). */
export async function suggestPhotoColorsAction(urls: string[], colors: string[]): Promise<(string | null)[]> {
  try {
    const images = await Promise.all(
      urls.map(async (url) => {
        if (!isOurPhotoUrl(url)) throw new Error("Foto desconocida");
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return { mimeType: "image/webp", data: Buffer.from(await res.arrayBuffer()).toString("base64") };
      }),
    );
    return await suggestPhotoColors(images, colors);
  } catch (err) {
    console.error("[nuevo-producto] falló la sugerencia de colores:", err);
    return urls.map(() => null);
  }
}

export type CreateResult =
  | { ok: true; productId: number; permalink: string; variations: number; errors: string[] }
  | { ok: false; error: string };

export async function createWebProductAction(input: {
  draft: ProductDraft;
  prices: Record<string, number | null>;
  photos: PhotoRef[];
  status: "draft" | "publish";
}): Promise<CreateResult> {
  try {
    const draft = parseDraft(input.draft);
    if (input.photos.length > MAX_PHOTOS) throw new Error(`Máximo ${MAX_PHOTOS} fotos`);
    for (const p of input.photos) {
      if (!isOurPhotoUrl(p.url)) throw new Error("Hay una foto que no se subió desde esta página");
      if (p.color !== "" && !draft.colors.includes(p.color)) throw new Error(`Hay una foto con un color que no está en la lista (${p.color || "sin color"})`);
    }
    const prices: Record<string, number | null> = {};
    for (const [id, price] of Object.entries(input.prices)) {
      if (price !== null && (!Number.isFinite(price) || price <= 0)) throw new Error("Los precios tienen que ser mayores a 0");
      prices[id] = price;
    }
    const status = input.status === "publish" ? "publish" : "draft";
    const result = await createWebProduct({ draft, prices, photos: input.photos, status });
    revalidatePath("/precios");
    return { ok: true, ...result };
  } catch (err) {
    console.error("[nuevo-producto] falló la creación:", err);
    return { ok: false, error: message(err, "No se pudo crear el producto en la web") };
  }
}
