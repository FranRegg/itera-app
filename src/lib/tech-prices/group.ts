import {
  normalizeModel,
  parseRamGb,
  parseScreen,
  parseStorageGb,
  type TechConfig,
  type TechFamily,
} from "./normalize";

export type WebVariation = {
  id: number;
  price: number | null;
  dateModified: string;
  attrs: Record<string, string>;
  /** false = "sin existencias" en la web; sin dato se toma como que hay. */
  inStock?: boolean;
};

export type TechColor = { variationId: number; color: string; price: number | null; inStock: boolean };

export type TechRow = {
  productId: number;
  productName: string;
  config: TechConfig;
  label: string;
  /** Precio único de la configuración; null si varía por color o no tiene. */
  price: number | null;
  varies: boolean;
  /** Producto sin variantes (ej. AirPods): su precio se cambia en el producto, no en variantes. */
  simple: boolean;
  /** En un producto simple hay un solo "color", con el id del producto como variationId. */
  colors: TechColor[];
  lastModified: string;
};

export type RowStock = { status: "in" | "out" | "partial"; outColors: string[] };

/** Stock de una fila: todos los colores con stock, ninguno, o algunos (y cuáles no). */
export function rowStock(row: Pick<TechRow, "colors">): RowStock {
  const outColors = row.colors.filter((c) => !c.inStock).map((c) => c.color);
  const status = outColors.length === 0 ? "in" : outColors.length === row.colors.length ? "out" : "partial";
  return { status, outColors };
}

/** Fila de un producto sin variantes: sin almacenamiento ni colores. */
export function simpleProductRow(
  product: { id: number; name: string; family: TechFamily },
  price: number | null,
  dateModified: string,
  inStock = true,
): TechRow {
  const { model, screen } = normalizeModel(product.family, product.name);
  return {
    productId: product.id,
    productName: product.name,
    config: { family: product.family, model, storageGb: 0, screen, ramGb: null },
    label: "",
    price,
    varies: false,
    simple: true,
    colors: [{ variationId: product.id, color: "—", price, inStock }],
    lastModified: dateModified,
  };
}

const attr = (attrs: Record<string, string>, ...names: string[]) => {
  for (const n of names) {
    const key = Object.keys(attrs).find((k) => k.toLowerCase() === n.toLowerCase());
    if (key) return attrs[key];
  }
  return "";
};

function storageLabel(gb: number): string {
  return gb >= 1024 && gb % 1024 === 0 ? `${gb / 1024}TB` : `${gb}GB`;
}

/** Agrupa las variantes de un producto por configuración (todo menos el color). */
export function groupVariations(
  product: { id: number; name: string; family: TechFamily },
  variations: WebVariation[],
): TechRow[] {
  const base = normalizeModel(product.family, product.name);
  const groups = new Map<string, TechRow>();

  for (const v of variations) {
    const cond = attr(v.attrs, "Condición", "Condicion");
    if (cond && !/nuevo/i.test(cond)) continue;
    const storageGb = parseStorageGb(attr(v.attrs, "Almacenamiento"));
    if (storageGb === null) continue;
    const screen = parseScreen(attr(v.attrs, "Display", "Pantalla"), { attribute: true }) ?? base.screen;
    const ramGb = parseRamGb(attr(v.attrs, "RAM"));

    const id = `${storageGb}|${screen ?? ""}|${ramGb ?? ""}`;
    let row = groups.get(id);
    if (!row) {
      const parts = [storageLabel(storageGb)];
      if (screen && !base.screen) parts.push(`${screen}"`);
      if (ramGb) parts.push(`${ramGb}GB RAM`);
      row = {
        productId: product.id,
        productName: product.name,
        config: { family: product.family, model: base.model, storageGb, screen, ramGb },
        label: parts.join(" · "),
        price: null,
        varies: false,
        simple: false,
        colors: [],
        lastModified: v.dateModified,
      };
      groups.set(id, row);
    }
    row.colors.push({ variationId: v.id, color: attr(v.attrs, "Color") || "—", price: v.price, inStock: v.inStock ?? true });
    if (v.dateModified > row.lastModified) row.lastModified = v.dateModified;
  }

  const rows = [...groups.values()];
  for (const row of rows) {
    const prices = new Set(row.colors.map((c) => c.price));
    row.varies = prices.size > 1;
    row.price = row.varies ? null : row.colors[0].price;
  }
  return rows.sort(
    (a, b) =>
      (a.config.screen ?? "").localeCompare(b.config.screen ?? "", undefined, { numeric: true }) ||
      a.config.storageGb - b.config.storageGb ||
      (a.config.ramGb ?? 0) - (b.config.ramGb ?? 0),
  );
}

/** Días enteros transcurridos desde una fecha ISO. */
export function daysSince(iso: string, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000));
}

/** Un precio de tecnología se considera viejo después de estos días sin tocar. */
export const STALE_DAYS = 7;
