import "server-only";
import { createClient } from "@/lib/supabase/server";
import { configKey } from "@/lib/tech-prices/normalize";
import {
  cheapestByConfig,
  parseHutec,
  parseIRosarioCentro,
  parseRosarioNorte,
  type CompetitorOffer,
} from "@/lib/tech-prices/parsers";
import type { CompetitorPriceRow, CompetitorReadRow, CompetitorStore } from "@/lib/supabase/types";

export const COMPETITOR_STORES: { store: CompetitorStore; label: string }[] = [
  { store: "rosario_norte", label: "iPhone Rosario Norte" },
  { store: "irosariocentro", label: "iRosarioCentro" },
  { store: "hutec", label: "Hutec" },
];

const SOURCES: Record<CompetitorStore, { url: string; parse: (body: string) => CompetitorOffer[] }> = {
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

async function fetchStore(store: CompetitorStore): Promise<CompetitorOffer[]> {
  const { url, parse } = SOURCES[store];
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    headers: { "User-Agent": "Mozilla/5.0 (compatible; price-check)" },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const offers = cheapestByConfig(parse(await res.text()));
  // Si de golpe no hay nada, seguramente cambió la página: no pisar los datos buenos.
  if (offers.length === 0) throw new Error("No se encontraron productos (¿cambió la página?)");
  return offers;
}

/** Lee las 3 tiendas en paralelo. Las que andan reemplazan sus precios; las que fallan guardan el error. */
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
