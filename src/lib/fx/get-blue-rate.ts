import "server-only";
import { todayInArgentina } from "@/lib/dates";
import { findBlueRate, type BlueQuote, type BlueRate } from "./blue-rate";

const CURRENT_URL = "https://dolarapi.com/v1/dolares/blue";
const HISTORICAL_URL = "https://api.argentinadatos.com/v1/cotizaciones/dolares/blue";

async function fetchQuote(url: string): Promise<BlueQuote | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const json = (await res.json()) as { compra?: unknown; venta?: unknown };
    const compra = Number(json.compra);
    const venta = Number(json.venta);
    return Number.isFinite(compra) && Number.isFinite(venta) ? { compra, venta } : null;
  } catch (err) {
    console.error("[fx] no se pudo obtener el blue de", url, err);
    return null;
  }
}

/** Dólar blue (compra y venta) para la fecha de un trabajo; null si no se consiguió. */
export function getBlueRateForDate(date: string): Promise<BlueRate | null> {
  return findBlueRate(date, todayInArgentina(), {
    current: () => fetchQuote(CURRENT_URL),
    historical: (day) => fetchQuote(`${HISTORICAL_URL}/${day.replaceAll("-", "/")}`),
  });
}
