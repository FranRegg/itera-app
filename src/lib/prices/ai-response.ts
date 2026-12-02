import { z } from "zod";
import type { Currency } from "@/lib/supabase/types";
import { absoluteUrl, toCurrency } from "./html";

/** Un producto leído de una página: lo que se guarda en cada revisión. */
export type PageReading = { url: string; name: string; price: number; currency: Currency };

const productSchema = z.object({
  found: z.boolean(),
  name: z.string().nullable().optional(),
  price: z.number().nullable().optional(),
  currency: z.string().nullable().optional(),
});

const listSchema = z.object({
  products: z
    .array(z.object({ name: z.string(), price: z.number(), currency: z.string(), url: z.string() }))
    .default([]),
});

export function parseProductResponse(jsonText: string, pageUrl: string): PageReading | null {
  const r = productSchema.parse(JSON.parse(jsonText));
  const name = r.name?.trim() ?? "";
  const currency = toCurrency(r.currency);
  if (!r.found || name === "" || !currency || !(typeof r.price === "number" && r.price > 0)) return null;
  return { url: pageUrl, name, price: r.price, currency };
}

export function parseListResponse(jsonText: string, pageUrl: string): PageReading[] {
  const r = listSchema.parse(JSON.parse(jsonText));
  const seen = new Set<string>();
  const readings: PageReading[] = [];
  for (const p of r.products) {
    const url = absoluteUrl(p.url, pageUrl);
    const currency = toCurrency(p.currency);
    const name = p.name.trim();
    if (!url || !currency || name === "" || !(p.price > 0) || seen.has(url)) continue;
    seen.add(url);
    readings.push({ url, name, price: p.price, currency });
  }
  return readings;
}
