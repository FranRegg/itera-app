import "server-only";
import { getWooCommerceClient } from "./client";
import { groupVariations, type TechRow, type WebVariation } from "@/lib/tech-prices/group";
import type { TechFamily } from "@/lib/tech-prices/normalize";

type WcCategoryRaw = { id: number; name: string };
type WcProductRaw = { id: number; name: string; categories: { id: number }[] };
type WcVariationRaw = {
  id: number;
  regular_price: string;
  date_modified: string;
  attributes: { name: string; option: string }[];
};

function familyOfCategory(name: string): TechFamily | null {
  if (/iphone/i.test(name)) return "iphone";
  if (/ipad/i.test(name)) return "ipad";
  if (/mac\s*book/i.test(name)) return "macbook";
  return null;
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
    const family = p.categories.map((c) => families.get(c.id)).find(Boolean);
    return family ? [{ id: p.id, name: p.name, family }] : [];
  });
}

/** Filas de precios (una por producto + configuración sin color) de los productos variables de iPhone, iPad y MacBook. */
export async function listTechRows(): Promise<TechRow[]> {
  const client = getWooCommerceClient();
  const families = await techFamiliesByCategory(client);
  if (families.size === 0) return [];

  const { data: products } = await client.get("products", {
    category: [...families.keys()].join(","),
    type: "variable",
    status: "publish",
    per_page: 100,
  });

  const rows = await Promise.all(
    (products as WcProductRaw[]).map(async (p) => {
      const family = p.categories.map((c) => families.get(c.id)).find(Boolean);
      if (!family) return [];
      const { data } = await client.get(`products/${p.id}/variations`, { per_page: 100 });
      const variations: WebVariation[] = (data as WcVariationRaw[]).map((v) => ({
        id: v.id,
        price: v.regular_price ? Number(v.regular_price) : null,
        dateModified: v.date_modified,
        attrs: Object.fromEntries(v.attributes.map((a) => [a.name, a.option])),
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
