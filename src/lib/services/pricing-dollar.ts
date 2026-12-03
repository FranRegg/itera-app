import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getTodayBlueSell } from "@/lib/fx/get-rate";
import { pricingDollar } from "@/lib/pricing/auto-price";

/** Dólar de precios de hoy (blue venta + ajuste) y redondeo en pesos, o null si no hay blue real. */
export async function getTodayPricingDollar(): Promise<{
  blueSell: number;
  dollar: number;
  rounding: number;
} | null> {
  const blueSell = await getTodayBlueSell();
  if (blueSell === null) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("pricing_settings")
    .select("blue_offset, rounding")
    .eq("id", true)
    .single();
  if (error) throw error;
  return {
    blueSell: Number(blueSell),
    dollar: pricingDollar(Number(blueSell), Number(data.blue_offset)),
    rounding: Number(data.rounding),
  };
}
