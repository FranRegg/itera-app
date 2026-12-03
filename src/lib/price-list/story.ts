import { chunkStories, itemDetail, type PriceListItem } from "./items";
import { arsPrice } from "./pricing";

export const STORY_ROWS = 10;
export const MAX_STORY_ROWS = 12;
export const DEFAULT_STORY_TITLE = "iPhones";
/** Tipo de lista: usados o sellados (nuevos). */
export type ListKind = "used" | "new";

/** Subtítulo y garantía por defecto según el tipo de lista (los usados no tienen garantía oficial). */
export const STORY_DEFAULTS: Record<ListKind, { subtitle: string; warranty: string }> = {
  used: { subtitle: "Usados", warranty: "" },
  new: { subtitle: "Sellados", warranty: "1 Año de Garantía Oficial Apple" },
};

export type StoryRow = { model: string; detail: string; usd: string; ars: string | null };
export type StoryPage = {
  title: string;
  subtitle: string;
  /** Frase de garantía del pie; vacía = no se muestra. */
  warranty: string;
  date: string;
  page: number;
  pages: number;
  items: StoryRow[];
};

const number = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

/** Historias listas para dibujar: 10 equipos por historia, precios en USD y pesos. */
export function storyPages(
  items: (Pick<PriceListItem, "model" | "storage" | "battery" | "color"> & { priceUsd: number })[],
  opts: { dollar: number | null; rounding: number; title: string; subtitle: string; warranty: string; date: string },
): StoryPage[] {
  const chunks = chunkStories(items, STORY_ROWS);
  return chunks.map((chunk, i) => ({
    title: opts.title.trim() || DEFAULT_STORY_TITLE,
    subtitle: opts.subtitle.trim(),
    warranty: opts.warranty.trim(),
    date: opts.date,
    page: i + 1,
    pages: chunks.length,
    items: chunk.map((it) => ({
      model: it.model,
      detail: itemDetail(it),
      usd: "US$ " + number.format(it.priceUsd),
      ars: opts.dollar ? "$" + number.format(arsPrice(it.priceUsd, opts.dollar, opts.rounding)) : null,
    })),
  }));
}

function str(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

/** Valida lo que llega al generador de imágenes. */
export function parseStoryPage(raw: unknown): StoryPage | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || !Array.isArray(r.items) || r.items.length === 0) return null;
  const page = Math.max(1, Math.floor(Number(r.page) || 1));
  return {
    title: str(r.title, 30) || DEFAULT_STORY_TITLE,
    subtitle: str(r.subtitle, 30),
    warranty: str(r.warranty, 60),
    date: str(r.date, 20),
    page,
    pages: Math.max(page, Math.floor(Number(r.pages) || 1)),
    items: r.items.slice(0, MAX_STORY_ROWS).map((it: Record<string, unknown>) => ({
      model: str(it?.model, 40),
      detail: str(it?.detail, 60),
      usd: str(it?.usd, 16),
      ars: str(it?.ars, 20) || null,
    })),
  };
}
