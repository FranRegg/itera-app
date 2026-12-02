import type { Currency } from "@/lib/supabase/types";

const arsFormatter = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});
const usdFormatter = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

export function formatMoney(amount: number, currency: Currency): string {
  return currency === "ARS" ? arsFormatter.format(amount) : `US$ ${usdFormatter.format(amount)}`;
}
