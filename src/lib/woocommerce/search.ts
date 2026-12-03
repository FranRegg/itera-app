import "server-only";
import { getWooCommerceClient } from "./client";

export type WcProductOption = {
  id: number;
  name: string;
  price: string;
  image: string | null;
};

/** Busca productos de la tienda por nombre (sin los que están en la papelera). */
export async function searchWcProducts(query: string): Promise<WcProductOption[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const client = getWooCommerceClient();
  const { data } = await client.get("products", { search: q, per_page: 20, status: "publish" });
  const rows = data as Array<{
    id: number;
    name: string;
    regular_price: string;
    images: { src: string }[];
  }>;
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    price: p.regular_price,
    image: p.images[0]?.src ?? null,
  }));
}
