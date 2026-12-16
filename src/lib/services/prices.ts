import "server-only";
import { isTransientGeminiError } from "@/lib/ai/gemini/retry";
import { createClient } from "@/lib/supabase/server";
import type { Currency, PriceSource, PriceSourceKind, TrackedProduct } from "@/lib/supabase/types";
import { extractStructuredPrice, htmlToText } from "@/lib/prices/html";
import { isAllowedByRobots } from "@/lib/prices/robots";
import { ACCEPT_PAGE, browserHeaders } from "@/lib/prices/browser-headers";
import { cheapestByArticle, diffReading } from "@/lib/prices/changes";
import type { PageReading } from "@/lib/prices/ai-response";
import { readListWithAi, readProductWithAi } from "@/lib/ai/gemini/read-prices";

const TIMEOUT_MS = 15_000;
const PAUSE_MS = 3_000;

/** Error con un mensaje pensado para mostrarle al usuario. */
class PriceReadError extends Error {}

export type TrackedProductDetail = TrackedProduct & {
  article: { id: string; name: string; last_cost_amount: number | null; last_cost_currency: Currency | null } | null;
  readings: { price: number; currency: Currency; read_at: string }[];
};

export type PriceSourceDetail = PriceSource & { products: TrackedProductDetail[] };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function download(url: string): Promise<Response> {
  return fetch(url, {
    // Como un navegador común: nunca con el nombre del negocio (ver browser-headers).
    headers: browserHeaders(ACCEPT_PAGE),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
}

async function assertAllowed(url: string, robotsCache: Map<string, string>): Promise<void> {
  const target = new URL(url);
  let robots = robotsCache.get(target.origin);
  if (robots === undefined) {
    try {
      const res = await download(`${target.origin}/robots.txt`);
      robots = res.ok ? await res.text() : "";
    } catch {
      robots = "";
    }
    robotsCache.set(target.origin, robots);
  }
  if (!isAllowedByRobots(robots, target.pathname + target.search)) {
    throw new PriceReadError("La página pide que no se lea esta dirección de forma automática (robots.txt).");
  }
}

async function readSource(source: PriceSource, robotsCache: Map<string, string>): Promise<PageReading[]> {
  await assertAllowed(source.url, robotsCache);
  const res = await download(source.url);
  if (!res.ok) throw new PriceReadError(`La página respondió con error ${res.status}.`);
  const html = await res.text();

  if (source.kind === "product") {
    const structured = extractStructuredPrice(html);
    if (structured) {
      return [{ url: source.url, name: structured.name ?? source.url, price: structured.price, currency: structured.currency }];
    }
    const reading = await readProductWithAi(htmlToText(html, source.url), source.url);
    if (!reading) throw new PriceReadError("No se pudo leer el precio de esta página.");
    return [reading];
  }

  const readings = await readListWithAi(htmlToText(html, source.url), source.url);
  if (readings.length === 0) throw new PriceReadError("No se encontraron productos con precio en esta página.");
  return readings;
}

async function saveReadings(sourceId: string, readings: PageReading[], checkedAt: string): Promise<void> {
  const supabase = await createClient();
  const { data: existing, error } = await supabase
    .from("tracked_products")
    .select("id, url, current_price, currency")
    .eq("source_id", sourceId);
  if (error) throw error;
  const byUrl = new Map(
    existing.map((p) => [p.url as string, { id: p.id as string, current_price: Number(p.current_price), currency: p.currency as Currency }])
  );

  for (const r of readings) {
    const current = byUrl.get(r.url) ?? null;
    const diff = diffReading(current, r);
    let productId: string;

    if (diff.kind === "new" || !current) {
      const { data: created, error: insertError } = await supabase
        .from("tracked_products")
        .insert({ source_id: sourceId, url: r.url, name: r.name, currency: r.currency, current_price: r.price, last_seen_at: checkedAt })
        .select("id")
        .single();
      if (insertError) throw insertError;
      productId = created.id;
    } else {
      productId = current.id;
      const changes =
        diff.kind === "changed"
          ? { current_price: r.price, currency: r.currency, previous_price: diff.previousPrice, price_changed_at: checkedAt }
          : {};
      const { error: updateError } = await supabase
        .from("tracked_products")
        .update({ name: r.name, last_seen_at: checkedAt, ...changes })
        .eq("id", productId);
      if (updateError) throw updateError;
      if (diff.kind === "same") continue;
    }

    const { error: readingError } = await supabase
      .from("price_readings")
      .insert({ product_id: productId, price: r.price, currency: r.currency, read_at: checkedAt });
    if (readingError) throw readingError;
  }
}

/** Lee y guarda un link. Devuelve el mensaje de error, o null si salió bien. */
async function checkSource(source: PriceSource, robotsCache: Map<string, string>): Promise<string | null> {
  const supabase = await createClient();
  const checkedAt = new Date().toISOString();
  let message: string | null = null;
  try {
    const readings = await readSource(source, robotsCache);
    await saveReadings(source.id, readings, checkedAt);
  } catch (err) {
    console.error(`[precios] no se pudo revisar ${source.url}:`, err);
    message =
      err instanceof PriceReadError
        ? err.message
        : isTransientGeminiError(err)
          ? "La IA de Google (Gemini) está saturada en este momento. Probá de nuevo en unos minutos."
          : "No se pudo leer la página (sin conexión, la página tardó demasiado o cambió su formato).";
  }
  const { error } = await supabase
    .from("price_sources")
    .update({ last_checked_at: checkedAt, last_error: message })
    .eq("id", source.id);
  if (error) throw error;
  return message;
}

async function listSourceRows(): Promise<PriceSource[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("price_sources").select("*").order("created_at");
  if (error) throw error;
  return data as PriceSource[];
}

/** Revisa todos los links, de a uno, con una pausa entre páginas del mismo sitio. */
export async function checkAllSources(): Promise<{ checked: number; failed: number }> {
  const sources = await listSourceRows();
  const robotsCache = new Map<string, string>();
  const lastHit = new Map<string, number>();
  let failed = 0;

  for (const source of sources) {
    const host = new URL(source.url).host;
    const last = lastHit.get(host);
    if (last !== undefined) {
      const wait = PAUSE_MS - (Date.now() - last);
      if (wait > 0) await sleep(wait);
    }
    if (await checkSource(source, robotsCache)) failed++;
    lastHit.set(host, Date.now());
  }
  return { checked: sources.length, failed };
}

/** Agrega un link y lo lee enseguida. Si es un producto, lo relaciona con el artículo elegido. */
export async function addSource(input: {
  url: string;
  kind: PriceSourceKind;
  articleId: string | null;
}): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("price_sources")
    .insert({ url: input.url, kind: input.kind })
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") return { error: "Ese link ya está en seguimiento." };
    throw error;
  }

  const readError = await checkSource(data as PriceSource, new Map());
  if (!readError && input.kind === "product" && input.articleId) {
    const { error: linkError } = await supabase
      .from("tracked_products")
      .update({ article_id: input.articleId })
      .eq("source_id", data.id);
    if (linkError) throw linkError;
  }
  return { error: readError };
}

export async function listTrackedSources(): Promise<PriceSourceDetail[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("price_sources")
    .select(
      "*, products:tracked_products(*, article:articles(id, name, last_cost_amount, last_cost_currency), readings:price_readings(price, currency, read_at))"
    )
    .order("created_at");
  if (error) throw error;

  return (data as unknown as PriceSourceDetail[]).map((source) => ({
    ...source,
    products: source.products
      .map((p) => ({
        ...p,
        current_price: Number(p.current_price),
        previous_price: p.previous_price === null ? null : Number(p.previous_price),
        article: p.article
          ? {
              ...p.article,
              last_cost_amount: p.article.last_cost_amount === null ? null : Number(p.article.last_cost_amount),
            }
          : null,
        readings: p.readings
          .map((r) => ({ ...r, price: Number(r.price) }))
          .sort((a, b) => (a.read_at < b.read_at ? 1 : -1)),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "es")),
  }));
}

export async function linkProduct(productId: string, articleId: string | null): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.from("tracked_products").update({ article_id: articleId }).eq("id", productId);
  if (error) throw error;
}

export async function deleteSource(id: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.from("price_sources").delete().eq("id", id);
  if (error) throw error;
}

/** Precio de tienda de cada artículo relacionado (el más barato). */
export async function storePricesByArticle(): Promise<Map<string, { amount: number; currency: Currency }>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tracked_products")
    .select("article_id, current_price, currency")
    .not("article_id", "is", null);
  if (error) throw error;
  return cheapestByArticle(
    data.map((p) => ({
      article_id: p.article_id as string,
      current_price: Number(p.current_price),
      currency: p.currency as Currency,
    }))
  );
}
