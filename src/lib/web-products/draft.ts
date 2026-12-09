import { parseScreen, parseStorageGb, type TechFamily } from "../tech-prices/normalize";

/** Borrador de un producto nuevo de tecnología, editable en la vista previa. */
export type ProductDraft = {
  name: string;
  family: TechFamily;
  /** "256GB", "1TB" */
  storages: string[];
  colors: string[];
  /** Pulgadas enteras sin comillas ("11"); vacío si no aplica. */
  screens: string[];
  /** GB de RAM ("16"); vacío si no aplica. */
  rams: string[];
  /** Texto plano; párrafos separados por línea en blanco. */
  description: string;
};

export type DraftConfig = { storage: string; screen: string | null; ram: string | null };

const FAMILIES: TechFamily[] = ["iphone", "ipad", "macbook", "samsung", "airpods"];

/** Familias de celulares: cada tamaño de pantalla es otro modelo, así que no hay pantallas ni RAM como opción. */
const PHONE_FAMILIES: TechFamily[] = ["iphone", "samsung"];

export function isPhoneDraft(d: Pick<ProductDraft, "family">): boolean {
  return PHONE_FAMILIES.includes(d.family);
}

/** Familias que se publican como producto simple (sin variantes): un solo precio. */
const SIMPLE_FAMILIES: TechFamily[] = ["airpods"];

export function isSimpleDraft(d: Pick<ProductDraft, "family">): boolean {
  return SIMPLE_FAMILIES.includes(d.family);
}

const CATEGORY_IDS: Record<TechFamily, number> = { iphone: 21, ipad: 38, macbook: 35, samsung: 39, airpods: 28 };

export function categoryIdFor(family: TechFamily): number {
  return CATEGORY_IDS[family];
}

const unique = (values: string[]) => [...new Set(values.filter((v) => v !== ""))];
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.map((v) => String(v ?? "").trim()) : [];

export function storageLabel(gb: number): string {
  return gb >= 1024 && gb % 1024 === 0 ? `${gb / 1024}TB` : `${gb}GB`;
}

/**
 * Valida y normaliza el borrador (lo que devuelve la IA o lo que edita el usuario).
 * Con `partial`, acepta que falten almacenamientos o colores (la vista previa los pide).
 */
export function parseDraft(json: unknown, opts: { partial?: boolean } = {}): ProductDraft {
  const raw = (json ?? {}) as Record<string, unknown>;
  const name = String(raw.name ?? "").trim();
  if (!name) throw new Error("Falta el nombre del producto");
  const family = String(raw.family ?? "") as TechFamily;
  if (!FAMILIES.includes(family)) throw new Error("La familia tiene que ser iPhone, iPad, MacBook, Samsung o AirPods");
  const description = String(raw.description ?? "").trim();
  // Producto simple: sin almacenamientos, colores, pantallas ni RAM.
  if (isSimpleDraft({ family })) return { name, family, storages: [], colors: [], screens: [], rams: [], description };

  const storages = unique(
    strings(raw.storages).map((s) => {
      const gb = parseStorageGb(s);
      return gb === null ? "" : storageLabel(gb);
    }),
  ).sort((a, b) => (parseStorageGb(a) ?? 0) - (parseStorageGb(b) ?? 0));
  if (storages.length === 0 && !opts.partial) throw new Error("Falta al menos un almacenamiento (ej. 256GB)");

  const colors = unique(strings(raw.colors));
  if (colors.length === 0 && !opts.partial) throw new Error("Falta al menos un color");

  const screens = unique(
    strings(raw.screens).map((s) => parseScreen(s, { attribute: true }) ?? s.match(/^(\d{1,2})\b/)?.[1] ?? ""),
  );
  const rams = unique(strings(raw.rams).map((s) => s.match(/(\d+)/)?.[1] ?? ""));

  // Pantalla y RAM son opciones de variante solo si hay más de una (si no, van en el nombre o la
  // descripción). En celulares (iPhone, Samsung) nunca: cada tamaño es otro modelo.
  const options = (values: string[]) => (values.length > 1 && !isPhoneDraft({ family }) ? values : []);

  return { name, family, storages, colors, screens: options(screens), rams: options(rams), description };
}

/** Configuraciones sin color: almacenamiento × pantalla × RAM, ordenadas. Un producto simple tiene una sola. */
export function draftConfigs(d: ProductDraft): DraftConfig[] {
  if (isSimpleDraft(d)) return [{ storage: "", screen: null, ram: null }];
  const screens = d.screens.length ? [...d.screens].sort((a, b) => Number(a) - Number(b)) : [null];
  const rams = d.rams.length ? [...d.rams].sort((a, b) => Number(a) - Number(b)) : [null];
  const storages = [...d.storages].sort((a, b) => (parseStorageGb(a) ?? 0) - (parseStorageGb(b) ?? 0));
  const result: DraftConfig[] = [];
  for (const screen of screens)
    for (const storage of storages) for (const ram of rams) result.push({ storage, screen, ram });
  return result;
}

export function configLabel(c: DraftConfig): string {
  if (!c.storage) return "Precio único";
  const parts = [c.storage];
  if (c.screen) parts.push(`${c.screen}"`);
  if (c.ram) parts.push(`${c.ram}GB RAM`);
  return parts.join(" · ");
}

/** Clave estable de una configuración (para los precios). */
export function configId(c: DraftConfig): string {
  return `${c.storage}|${c.screen ?? ""}|${c.ram ?? ""}`;
}
