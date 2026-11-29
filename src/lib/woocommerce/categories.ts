import "server-only";
import { getWooCommerceClient } from "./client";
import type { WcCategory } from "@/lib/supabase/types";

/** Trae las categorías de WooCommerce en vivo, para poblar el <select> del formulario. */
export async function listWcCategories(): Promise<WcCategory[]> {
  const client = getWooCommerceClient();
  const { data } = await client.get("products/categories", { per_page: 100 });
  const rows = data as Array<{ id: number; name: string }>;
  return rows.map((c) => ({ id: c.id, name: c.name }));
}
