import "server-only";
import { createClient } from "@/lib/supabase/server";
import { todayInArgentina } from "@/lib/dates";
import { getBlueRateForDate } from "@/lib/fx/get-blue-rate";
import { ACCEPT_DATA, ACCEPT_PAGE, browserHeaders } from "@/lib/prices/browser-headers";
import { configKey } from "@/lib/tech-prices/normalize";
import {
  cheapestByConfig,
  parseHutec,
  parseIRosarioCentro,
  parseRosarioNorte,
  parseStar,
  type CompetitorOffer,
} from "@/lib/tech-prices/parsers";
import type { CompetitorPriceRow, CompetitorReadRow, CompetitorStore } from "@/lib/supabase/types";

export const COMPETITOR_STORES: { store: CompetitorStore; label: string }[] = [
  { store: "rosario_norte", label: "iPhone Rosario Norte" },
  { store: "irosariocentro", label: "iRosarioCentro" },
  { store: "hutec", label: "Hutec" },
  { store: "star", label: "Star Computación" },
];

const SOURCES: Record<
  Exclude<CompetitorStore, "star">,
  { url: string; parse: (body: string) => CompetitorOffer[] }
> = {
  rosario_norte: {
    url: "https://iphonerosarionorte.com/api/stock",
    parse: (body) => parseRosarioNorte(JSON.parse(body)),
  },
  irosariocentro: {
    url: "https://irosariocentro.com/api/products",
    parse: (body) => parseIRosarioCentro(JSON.parse(body)),
  },
  // Archivo JS de contenido: se lee como texto, nunca se ejecuta.
  hutec: { url: "https://hutec.com.ar/productos.js", parse: parseHutec },
};

// Star Computación: listados de iPhone e iPad. Su robots.txt pide 10 s entre pedidos y no
// permite leer /api/, así que se leen las páginas HTML de a una, con pausa.
const STAR_LISTS = [
  "https://www.starcomputacion.com.ar/prods/electronica-2/apple-209/", // iPhone
  "https://www.starcomputacion.com.ar/prods/electronica-2/ipads-278/", // iPad
];
const STAR_HOME = "https://www.starcomputacion.com.ar/";
const STAR_PAGE_SIZE = 30;
const STAR_MAX_PAGES = 4;
// Pausa entre páginas de Star: al azar entre 10 s (lo que pide su robots.txt) y 20 s.
const STAR_DELAY_MS: [number, number] = [10_000, 20_000];
// Antes de empezar, cada tienda espera un rato al azar para no leerlas todas en el mismo segundo.
const STORE_START_DELAY_MS: [number, number] = [0, 8_000];

async function fetchText(url: string, opts: { accept: string; referer: string }): Promise<string> {
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    headers: browserHeaders(opts.accept, opts.referer),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const randomPause = ([min, max]: [number, number]) => pause(min + Math.random() * (max - min));

async function fetchStar(): Promise<CompetitorOffer[]> {
  const blue = await getBlueRateForDate(todayInArgentina());
  if (!blue) throw new Error("No se pudo obtener el dólar blue para pasar sus precios a USD");
  const offers: CompetitorOffer[] = [];
  let first = true;
  for (const list of STAR_LISTS) {
    // Las páginas cuentan desde 0: la URL sola es la primera y "?page=1" la segunda.
    for (let page = 0; page < STAR_MAX_PAGES; page++) {
      if (!first) await randomPause(STAR_DELAY_MS);
      first = false;
      const url = page === 0 ? list : `${list}?page=${page}`;
      const html = await fetchText(url, { accept: ACCEPT_PAGE, referer: page === 0 ? STAR_HOME : list });
      const cards = html.match(/<a class="product"/g)?.length ?? 0;
      offers.push(...parseStar(html, blue.venta));
      if (cards < STAR_PAGE_SIZE) break;
    }
  }
  return offers;
}

async function fetchStore(store: CompetitorStore): Promise<CompetitorOffer[]> {
  await randomPause(STORE_START_DELAY_MS);
  let parsed: CompetitorOffer[];
  if (store === "star") {
    parsed = await fetchStar();
  } else {
    // Sus datos los carga la propia web: el pedido viene "desde" su página principal.
    const { url, parse } = SOURCES[store];
    parsed = parse(await fetchText(url, { accept: ACCEPT_DATA, referer: `${new URL(url).origin}/` }));
  }
  const offers = cheapestByConfig(parsed);
  // Si de golpe no hay nada, seguramente cambió la página: no pisar los datos buenos.
  if (offers.length === 0) throw new Error("No se encontraron productos (¿cambió la página?)");
  return offers;
}

/** Lee las tiendas en paralelo. Las que andan reemplazan sus precios; las que fallan guardan el error. */
export async function readCompetitors(): Promise<{ store: CompetitorStore; ok: boolean; count: number; error?: string }[]> {
  const supabase = await createClient();
  const results = await Promise.allSettled(COMPETITOR_STORES.map(({ store }) => fetchStore(store)));
  const now = new Date().toISOString();

  return Promise.all(
    COMPETITOR_STORES.map(async ({ store }, i) => {
      const r = results[i];
      if (r.status === "rejected") {
        const message = r.reason instanceof Error ? r.reason.message : String(r.reason);
        await supabase
          .from("competitor_reads")
          .upsert({ store, last_error: message, last_error_at: now }, { onConflict: "store" });
        return { store, ok: false, count: 0, error: message };
      }
      const del = await supabase.from("competitor_prices").delete().eq("store", store);
      if (del.error) throw del.error;
      const ins = await supabase.from("competitor_prices").insert(
        r.value.map((o) => ({
          store,
          key: configKey(o.config),
          screen: o.config.screen,
          ram_gb: o.config.ramGb,
          name: o.name,
          price_usd: o.priceUsd,
          condition: o.condition,
          read_at: now,
        })),
      );
      if (ins.error) throw ins.error;
      await supabase
        .from("competitor_reads")
        .upsert({ store, last_ok_at: now, last_error: null, last_error_at: null }, { onConflict: "store" });
      return { store, ok: true, count: r.value.length };
    }),
  );
}

/** Precios guardados de la competencia; por defecto solo nuevos (Tecnología y productos nuevos). */
export async function listCompetitorPrices(condition: "new" | "used" = "new"): Promise<CompetitorPriceRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("competitor_prices").select("*").eq("condition", condition);
  if (error) throw error;
  return (data ?? []).map((r) => ({ ...r, price_usd: Number(r.price_usd) })) as CompetitorPriceRow[];
}

export async function listCompetitorReads(): Promise<CompetitorReadRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("competitor_reads").select("*");
  if (error) throw error;
  return (data ?? []) as CompetitorReadRow[];
}
