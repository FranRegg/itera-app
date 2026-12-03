/** Lista de equipos del proveedor (leída de una imagen por IA). */

export type PriceListItem = {
  id: string;
  model: string;
  storage: string | null;
  battery: number | null;
  color: string | null;
  notes: string | null;
  costUsd: number;
  featured: boolean;
};

function text(value: unknown, max = 80): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value).replace(/\s+/g, " ").trim().slice(0, max)
    : "";
}

/** "u$d1.190" → 1190, "u$d230" → 230, 240 → 240. */
export function parseUsd(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value > 0 ? value : null;
  const s = text(value).replace(/[^\d.,]/g, "");
  if (!s) return null;
  const n = /^\d{1,3}([.,]\d{3})+$/.test(s) ? Number(s.replace(/[.,]/g, "")) : Number(s.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function storage(value: unknown): string | null {
  const m = text(value).match(/(\d+)\s*(GB|TB)/i);
  return m ? `${m[1]}${m[2].toUpperCase()}` : null;
}

function battery(value: unknown): number | null {
  const m = text(value).match(/\d+/);
  const n = m ? Number(m[0]) : NaN;
  return n >= 0 && n <= 100 ? n : null;
}

function titleCase(value: unknown): string | null {
  const s = text(value, 40).toLowerCase();
  return s ? s.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()) : null;
}

/** Valida la respuesta de la IA: descarta filas sin modelo, sin precio o "ingresando". */
export function parsePriceList(json: unknown): PriceListItem[] {
  const items = (json as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];
  const result: PriceListItem[] = [];
  items.forEach((raw: Record<string, unknown>, index) => {
    const model = text(raw?.model);
    const costUsd = parseUsd(raw?.cost ?? raw?.costUsd);
    if (!model || costUsd === null || /ingresando/i.test(model)) return;
    result.push({
      id: `item-${index}`,
      model,
      storage: storage(raw.storage),
      battery: battery(raw.battery),
      color: titleCase(raw.color),
      notes: text(raw.notes, 60) || null,
      costUsd,
      featured: raw.featured === true,
    });
  });
  return result;
}

/** "128GB · Batería 87% · Negro" */
export function itemDetail(i: Pick<PriceListItem, "storage" | "battery" | "color">): string {
  return [i.storage, i.battery !== null ? `Batería ${i.battery}%` : null, i.color].filter(Boolean).join(" · ");
}

/** Parte la lista en historias de `size` filas. */
export function chunkStories<T>(items: T[], size = 10): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += size) pages.push(items.slice(i, i + size));
  return pages;
}
