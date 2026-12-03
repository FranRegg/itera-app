import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ExchangeRate } from "@/lib/supabase/types";

type DolarApiResponse = {
  compra: number;
  venta: number;
};

const DOLAR_API_URL = "https://dolarapi.com/v1/dolares/oficial";

/**
 * Devuelve la cotización USD/ARS del día.
 * 1. Busca en `exchange_rates` si ya está cacheada para hoy.
 * 2. Si no, consulta dolarapi.com y la guarda.
 * 3. Si la API falla y no hay cache de hoy, usa la última cotización
 *    conocida (manual o automática) para no bloquear la operación.
 */
export async function getTodayExchangeRate(): Promise<ExchangeRate> {
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);

  const { data: cached } = await supabase
    .from("exchange_rates")
    .select("*")
    .eq("date", today)
    .maybeSingle();

  if (cached) return cached as ExchangeRate;

  try {
    const res = await fetch(DOLAR_API_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`dolarapi respondió ${res.status}`);
    const json = (await res.json()) as DolarApiResponse;

    const { data: inserted, error } = await supabase
      .from("exchange_rates")
      .insert({
        date: today,
        source: "dolarapi.com",
        usd_ars_buy: json.compra,
        usd_ars_sell: json.venta,
        is_manual: false,
      })
      .select("*")
      .single();

    if (error) throw error;
    return inserted as ExchangeRate;
  } catch (err) {
    console.error("[fx] fallo al obtener cotización de dolarapi.com, usando fallback:", err);
    return getLastKnownRateOrFallback(supabase);
  }
}

async function getLastKnownRateOrFallback(
  supabase: Awaited<ReturnType<typeof createClient>>
): Promise<ExchangeRate> {
  const { data: last } = await supabase
    .from("exchange_rates")
    .select("*")
    .order("date", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (last) return last as ExchangeRate;

  // No hay ninguna cotización cargada todavía: valor de emergencia conservador
  // para no romper el flujo. Queda marcado como manual para que se corrija.
  return {
    id: "fallback",
    date: new Date().toISOString().slice(0, 10),
    source: "fallback",
    usd_ars_buy: 1000,
    usd_ars_sell: 1000,
    blue_buy: null,
    blue_sell: null,
    is_manual: true,
    created_at: new Date().toISOString(),
  };
}

/**
 * Permite cargar manualmente la cotización del día (por ejemplo si
 * dolarapi.com está caído o el usuario quiere usar el dólar blue en vez
 * del oficial).
 */
export async function setManualExchangeRate(input: {
  date: string;
  usd_ars_buy: number;
  usd_ars_sell: number;
}) {
  const supabase = await createClient();
  const { error } = await supabase.from("exchange_rates").upsert(
    {
      date: input.date,
      source: "manual",
      usd_ars_buy: input.usd_ars_buy,
      usd_ars_sell: input.usd_ars_sell,
      is_manual: true,
    },
    { onConflict: "date" }
  );
  if (error) throw error;
}

/** Convierte un monto a USD usando compra (venta sería para comprar USD, no para valuar). */
export function toUsd(amount: number, currency: "ARS" | "USD", rate: ExchangeRate): number {
  return currency === "USD" ? amount : amount / rate.usd_ars_sell;
}

const DOLAR_BLUE_URL = "https://dolarapi.com/v1/dolares/blue";

/**
 * Blue venta del día, o null si no se pudo obtener uno real de hoy.
 * Nunca devuelve el fallback: con null el recálculo de precios no corre.
 */
export async function getTodayBlueSell(): Promise<number | null> {
  const rate = await getTodayExchangeRate();
  const today = new Date().toISOString().slice(0, 10);
  if (rate.date === today && rate.blue_sell) return rate.blue_sell;

  try {
    const res = await fetch(DOLAR_BLUE_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`dolarapi blue respondió ${res.status}`);
    const json = (await res.json()) as DolarApiResponse;
    if (!json.venta) throw new Error("dolarapi blue sin venta");

    if (rate.date === today && rate.id !== "fallback") {
      const supabase = await createClient();
      const { error } = await supabase
        .from("exchange_rates")
        .update({ blue_buy: json.compra, blue_sell: json.venta })
        .eq("id", rate.id);
      if (error) console.error("[fx] no se pudo guardar el blue:", error);
    }
    return json.venta;
  } catch (err) {
    console.error("[fx] no se pudo obtener el dólar blue:", err);
    return null;
  }
}
