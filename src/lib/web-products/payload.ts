import { categoryIdFor, configId, draftConfigs, isSimpleDraft, type ProductDraft } from "./draft";

/** Foto ya subida (URL pública) y el color al que corresponde, en el orden elegido. */
export type PhotoRef = { url: string; color: string };

export type NewProductInput = {
  draft: ProductDraft;
  /** Precio USD por configId; null = sin precio. */
  prices: Record<string, number | null>;
  photos: PhotoRef[];
  status: "draft" | "publish";
};

type WcAttribute =
  | { id: number; variation: boolean; visible: boolean; options: string[] }
  | { name: string; variation: boolean; visible: boolean; options: string[] };

export type WcNewProduct = {
  type: "variable" | "simple";
  name: string;
  status: "draft" | "publish";
  /** Solo en productos simples: el precio va en el producto. */
  regular_price?: string;
  description: string;
  categories: { id: number }[];
  images: { src: string }[];
  attributes: WcAttribute[];
};

type WcVariationAttribute = { id: number; option: string } | { name: string; option: string };

export type WcVariationCreate = {
  regular_price?: string;
  stock_status: "instock";
  image?: { id: number };
  attributes: WcVariationAttribute[];
};

// Atributos globales de la web (verificados el 2026-12-03).
const ATTR_STORAGE = 1;
const ATTR_COLOR = 4;
const ATTR_CONDITION = 3;

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Texto plano → HTML: un <p> por párrafo (separados por línea en blanco). */
export function descriptionHtml(text: string): string {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("\n");
}

/** Producto simple (ej. AirPods): un solo precio, sin variantes; solo el atributo Condición. */
function buildSimpleProduct(input: NewProductInput): WcNewProduct {
  const d = input.draft;
  const price = input.prices[configId(draftConfigs(d)[0])] ?? null;
  return {
    type: "simple",
    name: d.name,
    status: input.status,
    ...(price !== null && price > 0 ? { regular_price: String(price) } : {}),
    description: descriptionHtml(d.description),
    categories: [{ id: categoryIdFor(d.family) }],
    images: input.photos.map((p) => ({ src: p.url })),
    // Igual que los AirPods que ya estaban en la web: "Nuevo, Original".
    attributes: [{ id: ATTR_CONDITION, variation: false, visible: true, options: ["Nuevo", "Original"] }],
  };
}

/** POST products: el producto variable con sus atributos y todas las fotos (o simple, si la familia no tiene variantes). */
export function buildNewProduct(input: NewProductInput): WcNewProduct {
  if (isSimpleDraft(input.draft)) return buildSimpleProduct(input);
  const d = input.draft;
  const attributes: WcAttribute[] = [
    { id: ATTR_STORAGE, variation: true, visible: true, options: d.storages },
    { id: ATTR_COLOR, variation: true, visible: true, options: d.colors },
    { id: ATTR_CONDITION, variation: false, visible: true, options: ["Nuevo"] },
  ];
  if (d.screens.length) {
    attributes.push({ name: "Display", variation: true, visible: true, options: d.screens.map((s) => `${s}"`) });
  }
  if (d.rams.length) attributes.push({ name: "RAM", variation: true, visible: true, options: d.rams });
  return {
    type: "variable",
    name: d.name,
    status: input.status,
    description: descriptionHtml(d.description),
    categories: [{ id: categoryIdFor(d.family) }],
    images: input.photos.map((p) => ({ src: p.url })),
    attributes,
  };
}

/** Variantes: configuración × color. imageIds = id de WooCommerce de cada foto, por URL. */
export function buildVariations(input: NewProductInput, imageIds: Map<string, number>): WcVariationCreate[] {
  const d = input.draft;
  if (isSimpleDraft(d)) return [];
  const result: WcVariationCreate[] = [];
  for (const c of draftConfigs(d)) {
    const price = input.prices[configId(c)] ?? null;
    for (const color of d.colors) {
      const attributes: WcVariationAttribute[] = [
        { id: ATTR_STORAGE, option: c.storage },
        { id: ATTR_COLOR, option: color },
      ];
      if (c.screen) attributes.push({ name: "Display", option: `${c.screen}"` });
      if (c.ram) attributes.push({ name: "RAM", option: c.ram });
      const photo = input.photos.find((p) => p.color === color);
      const imageId = photo ? imageIds.get(photo.url) : undefined;
      result.push({
        ...(price !== null && price > 0 ? { regular_price: String(price) } : {}),
        stock_status: "instock",
        ...(imageId !== undefined ? { image: { id: imageId } } : {}),
        attributes,
      });
    }
  }
  return result;
}
