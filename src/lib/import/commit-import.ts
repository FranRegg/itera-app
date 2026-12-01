import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createArticle } from "@/lib/services/stock";
import { updateOnlineSaleSettings } from "@/lib/services/online-sale";
import { findBestArticleMatch } from "@/lib/services/invoice-matching";
import type { StockImportRow, TrabajoImportRow } from "./types";

export type ConfirmedStockRow = StockImportRow & { markedSold: boolean };

/**
 * Crea/reusa artículos y sus stock_movements para cada fila de Stock.
 * El matching es solo contra artículos creados DENTRO de esta misma
 * importación (no contra el catálogo preexistente).
 */
export async function confirmStockImport(rows: ConfirmedStockRow[]): Promise<{ created: number }> {
  const supabase = await createClient();
  const createdSoFar: { id: string; name: string }[] = [];
  let created = 0;

  for (const row of rows) {
    if (!row.detail) continue;

    let articleId = findBestArticleMatch(row.detail, createdSoFar);
    if (!articleId) {
      const article = await createArticle({ name: row.detail });
      createdSoFar.push({ id: article.id, name: article.name });
      articleId = article.id;
      created += 1;
    }

    if (row.purchasePrice) {
      const { amount, currency } = row.purchasePrice;
      const { error } = await supabase.from("stock_movements").insert({
        article_id: articleId,
        type: "purchase",
        quantity_delta: row.quantity,
        unit_price: amount,
        currency,
        exchange_rate: null,
        unit_price_usd: currency === "USD" ? amount : null,
        movement_date: row.purchaseDate,
        note: "Importado desde ITera.xlsx",
      });
      if (error) throw error;
    }

    if (row.markedSold) {
      const { error } = await supabase.from("stock_movements").insert({
        article_id: articleId,
        type: "sale",
        quantity_delta: -row.quantity,
        movement_date: row.purchaseDate,
        note: "Marcado como ya vendido al importar desde ITera.xlsx",
      });
      if (error) throw error;
    }

    if (row.salePrice) {
      await updateOnlineSaleSettings(articleId, {
        sell_online: false,
        sale_price: row.salePrice.amount,
        sale_price_currency: row.salePrice.currency,
        description: null,
        wc_category_id: null,
      });
    }
  }

  return { created };
}

export type ConfirmedTrabajoRow = TrabajoImportRow & { clientName: string | null };

function buildImportHash(row: ConfirmedTrabajoRow): string {
  return `${row.jobDate}|${row.description.slice(0, 80)}|${row.total ?? 0}`;
}

/**
 * Inserta un job por fila, con import_hash determinístico (fecha +
 * descripción + total) para que correr el importador dos veces por error
 * no duplique: se usa upsert con ignoreDuplicates sobre ese constraint
 * unique, que ya existe desde Fase 1.
 */
export async function confirmTrabajosImport(
  rows: ConfirmedTrabajoRow[]
): Promise<{ inserted: number }> {
  const supabase = await createClient();

  const payload = rows
    .filter((row) => row.description)
    .map((row) => ({
      job_date: row.jobDate,
      description: row.description,
      notes: row.observations || null,
      city: row.city || null,
      client_name: row.clientName,
      labor_price: row.manoDeObra ?? 0,
      historical_materials_cost: row.insumos,
      total_charged: row.total ?? 0,
      currency: "ARS" as const,
      dolar_compra_rate: row.dolarCompra,
      dolar_venta_rate: row.dolarVenta,
      status: "delivered" as const,
      import_hash: buildImportHash(row),
    }));

  const { error, count } = await supabase
    .from("jobs")
    .upsert(payload, { onConflict: "import_hash", ignoreDuplicates: true, count: "exact" });
  if (error) throw error;

  return { inserted: count ?? payload.length };
}
