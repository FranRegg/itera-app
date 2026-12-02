import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createArticle } from "@/lib/services/stock";
import { updateOnlineSaleSettings } from "@/lib/services/online-sale";
import { articleKey } from "./article-key";
import { stockRowSkipReason } from "./stock-row-filter";
import type { StockImportRow, TrabajoImportRow } from "./types";

type Supabase = Awaited<ReturnType<typeof createClient>>;

// Con ~150 hashes por solapa, el filtro `in` va en tandas para no armar URLs
// enormes contra la API de Supabase.
const HASH_CHUNK = 50;

async function findExistingHashes(
  supabase: Supabase,
  table: "stock_movements" | "jobs",
  hashes: string[]
): Promise<Set<string>> {
  const existing = new Set<string>();
  for (let i = 0; i < hashes.length; i += HASH_CHUNK) {
    const chunk = hashes.slice(i, i + HASH_CHUNK);
    const { data, error } = await supabase.from(table).select("import_hash").in("import_hash", chunk);
    if (error) throw error;
    for (const row of data ?? []) if (row.import_hash) existing.add(row.import_hash);
  }
  return existing;
}

/** Hashes de las filas del Excel que ya fueron importadas en una corrida anterior. */
export async function findAlreadyImported(input: {
  stock: string[];
  jobs: string[];
}): Promise<{ stock: string[]; jobs: string[] }> {
  const supabase = await createClient();
  const [stock, jobs] = await Promise.all([
    findExistingHashes(supabase, "stock_movements", input.stock),
    findExistingHashes(supabase, "jobs", input.jobs),
  ]);
  return { stock: [...stock], jobs: [...jobs] };
}

export type ConfirmedStockRow = StockImportRow & { markedSold: boolean };

function assertDates(rows: { date: string | null; label: string }[]) {
  const missing = rows.filter((r) => !r.date).map((r) => r.label);
  if (missing.length > 0) {
    throw new Error(`Faltan fechas válidas en: ${missing.slice(0, 5).join(", ")}`);
  }
}

/**
 * Crea/reusa artículos y sus stock_movements para cada fila de Stock.
 * Dos filas van al mismo artículo solo si el nombre es idéntico (ver
 * articleKey), y solo contra artículos creados DENTRO de esta misma
 * importación (no contra el catálogo preexistente).
 *
 * Las filas marcadas "Ya vendido" o con cantidad 0 no se cargan (no crean
 * artículo ni movimientos, ver stockRowSkipReason): no dejan huella, así que
 * en una reimportación vuelven a aparecer en la revisión.
 *
 * Las filas ya importadas (mismo import_hash) se saltean, así correr el
 * importador dos veces no duplica artículos ni stock.
 */
export async function confirmStockImport(
  rows: ConfirmedStockRow[]
): Promise<{ created: number; skipped: number; soldSkipped: number; zeroSkipped: number }> {
  const toLoad = rows.filter((r) => stockRowSkipReason(r) === null);
  assertDates(toLoad.map((r) => ({ date: r.purchaseDate, label: r.detail })));
  const supabase = await createClient();
  const alreadyImported = await findExistingHashes(
    supabase,
    "stock_movements",
    rows.map((r) => r.importHash)
  );
  // nombre normalizado → id del artículo creado en esta importación
  const createdSoFar = new Map<string, string>();
  let created = 0;
  let skipped = 0;
  const soldSkipped = rows.filter((r) => stockRowSkipReason(r) === "sold").length;
  const zeroSkipped = rows.filter((r) => stockRowSkipReason(r) === "zero").length;

  for (const row of toLoad) {
    if (alreadyImported.has(row.importHash)) {
      skipped += 1;
      continue;
    }

    const key = articleKey(row.detail);
    let articleId = createdSoFar.get(key);
    if (!articleId) {
      const article = await createArticle({ name: row.detail });
      createdSoFar.set(key, article.id);
      articleId = article.id;
      created += 1;
    }

    // El ingreso de stock se registra siempre (lleva el import_hash). Sin precio
    // de compra va como ajuste, para que la cantidad entre igual y no se pise
    // el último costo del artículo con un valor vacío.
    const price = row.purchasePrice;
    const { error: entryError } = await supabase.from("stock_movements").insert({
      article_id: articleId,
      type: price ? "purchase" : "adjustment",
      quantity_delta: row.quantity,
      unit_price: price?.amount ?? null,
      currency: price?.currency ?? null,
      exchange_rate: null,
      unit_price_usd: price?.currency === "USD" ? price.amount : null,
      movement_date: row.purchaseDate,
      note: price ? "Importado desde ITera.xlsx" : "Importado desde ITera.xlsx (sin precio de compra)",
      import_hash: row.importHash,
    });
    if (entryError) throw entryError;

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

  return { created, skipped, soldSkipped, zeroSkipped };
}

export type ConfirmedTrabajoRow = TrabajoImportRow & { clientName: string | null };

/**
 * Inserta un job por fila. El import_hash sale de los datos ORIGINALES del
 * Excel (no de lo editado en la revisión), así correr el importador dos veces
 * no duplica aunque se haya corregido una descripción: el upsert con
 * ignoreDuplicates se apoya en el unique de jobs.import_hash.
 */
export async function confirmTrabajosImport(
  rows: ConfirmedTrabajoRow[]
): Promise<{ inserted: number }> {
  const withDescription = rows.filter((row) => row.description);
  assertDates(withDescription.map((r) => ({ date: r.jobDate, label: r.description })));
  const supabase = await createClient();

  const payload = withDescription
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
      import_hash: row.importHash,
    }));
  if (payload.length === 0) return { inserted: 0 };

  const { error, count } = await supabase
    .from("jobs")
    .upsert(payload, { onConflict: "import_hash", ignoreDuplicates: true, count: "exact" });
  if (error) throw error;

  return { inserted: count ?? payload.length };
}
