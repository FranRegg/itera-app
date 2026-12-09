import "server-only";
import { getWooCommerceClient } from "./client";
import { groupVariations, simpleProductRow, type TechRow, type WebVariation } from "@/lib/tech-prices/group";
import type { TechFamily } from "@/lib/tech-prices/normalize";

type WcCategoryRaw = { id: number; name: string };
type WcProductRaw = {
  id: number;
  name: string;
  type: string;
  regular_price: string;
  date_modified: string;
  stock_status: string;
  categories: { id: number }[];
};
type WcVariationRaw = {
  id: number;
  regular_price: string;
  date_modified: string;
  stock_status: string;
  attributes: { name: string; option: string }[];
};

function familyOfCategory(name: string): TechFamily | null {
  if (/iphone/i.test(name)) return "iphone";
  if (/ipad/i.test(name)) return "ipad";
  if (/mac\s*book/i.test(name)) return "macbook";
  if (/samsung/i.test(name)) return "samsung";
  // En auriculares solo cuentan los AirPods (ver familyOfProduct).
  if (/auricular|audio/i.test(name)) return "airpods";
  return null;
}

/** Familia del producto según sus categorías; en auriculares, solo si es un AirPods. */
function familyOfProduct(p: WcProductRaw, families: Map<number, TechFamily>): TechFamily | null {
  const family = p.categories.map((c) => families.get(c.id)).find(Boolean) ?? null;
  if (family === "airpods" && !/airpods/i.test(p.name)) return null;
  return family;
}

async function techFamiliesByCategory(client: ReturnType<typeof getWooCommerceClient>) {
  const { data: cats } = await client.get("products/categories", { per_page: 100 });
  const families = new Map<number, TechFamily>();
  for (const c of cats as WcCategoryRaw[]) {
    const family = familyOfCategory(c.name);
    if (family) families.set(c.id, family);
  }
  return families;
}

/** Productos de tecnología de la web (cualquier estado), para detectar duplicados al cargar uno nuevo. */
export async function listWebTechProducts(): Promise<{ id: number; name: string; family: TechFamily }[]> {
  const client = getWooCommerceClient();
  const families = await techFamiliesByCategory(client);
  if (families.size === 0) return [];
  const { data } = await client.get("products", {
    category: [...families.keys()].join(","),
    status: "any",
    per_page: 100,
  });
  return (data as WcProductRaw[]).flatMap((p) => {
    const family = familyOfProduct(p, families);
    return family ? [{ id: p.id, name: p.name, family }] : [];
  });
}

/**
 * Filas de precios de iPhone, iPad, MacBook, Samsung y AirPods publicados: una por producto + configuración
 * sin color en los productos con variantes, y una por producto en los simples (ej. AirPods).
 */
export async function listTechRows(): Promise<TechRow[]> {
  const client = getWooCommerceClient();
  const families = await techFamiliesByCategory(client);
  if (families.size === 0) return [];

  const { data: products } = await client.get("products", {
    category: [...families.keys()].join(","),
    status: "publish",
    per_page: 100,
  });

  const rows = await Promise.all(
    (products as WcProductRaw[]).map(async (p) => {
      const family = familyOfProduct(p, families);
      if (!family) return [];
      if (p.type === "simple") {
        const price = p.regular_price ? Number(p.regular_price) : null;
        return [
          simpleProductRow({ id: p.id, name: p.name, family }, price, p.date_modified, p.stock_status !== "outofstock"),
        ];
      }
      if (p.type !== "variable") return [];
      const { data } = await client.get(`products/${p.id}/variations`, { per_page: 100 });
      const variations: WebVariation[] = (data as WcVariationRaw[]).map((v) => ({
        id: v.id,
        price: v.regular_price ? Number(v.regular_price) : null,
        dateModified: v.date_modified,
        attrs: Object.fromEntries(v.attributes.map((a) => [a.name, a.option])),
        inStock: v.stock_status !== "outofstock",
      }));
      return groupVariations({ id: p.id, name: p.name, family }, variations);
    }),
  );
  return rows
    .flat()
    .sort(
      (a, b) =>
        a.config.family.localeCompare(b.config.family) ||
        a.productName.localeCompare(b.productName, undefined, { numeric: true }),
    );
}

const stockStatus = (inStock: boolean) => (inStock ? "instock" : "outofstock");

/**
 * Marca con o sin existencias un producto simple o varias variantes de uno variable. La web no lleva
 * cantidades (manage_stock apagado), así que alcanza con el estado; WooCommerce recalcula el del producto.
 */
export async function setStock(
  target: { productId: number; simple: true } | { productId: number; simple: false; variationIds: number[] },
  inStock: boolean,
): Promise<void> {
  const client = getWooCommerceClient();
  if (target.simple) {
    await client.put(`products/${target.productId}`, { stock_status: stockStatus(inStock) });
    return;
  }
  await client.post(`products/${target.productId}/variations/batch`, {
    update: target.variationIds.map((id) => ({ id, stock_status: stockStatus(inStock) })),
  });
}

/** Actualiza el precio (USD) de un producto sin variantes. */
export async function updateSimpleProductPrice(productId: number, price: number): Promise<void> {
  const client = getWooCommerceClient();
  await client.put(`products/${productId}`, { regular_price: String(price) });
}

/** Actualiza el precio (USD) de varias variantes de un producto en un solo request. */
export async function updateVariationPrices(
  productId: number,
  updates: { id: number; price: number }[],
): Promise<void> {
  const client = getWooCommerceClient();
  await client.post(`products/${productId}/variations/batch`, {
    update: updates.map((u) => ({ id: u.id, regular_price: String(u.price) })),
  });
}
