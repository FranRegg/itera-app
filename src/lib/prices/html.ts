import type { Currency } from "@/lib/supabase/types";

export type StructuredPrice = { name: string | null; price: number; currency: Currency };

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
  nbsp: " ",
};

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    const lower = code.toLowerCase();
    if (lower.startsWith("#x")) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith("#")) return String.fromCodePoint(Number(lower.slice(1)));
    return NAMED_ENTITIES[lower] ?? match;
  });
}

/** "31.600,00", "31600.00", "$ 31.600", 45 → número positivo; si no, null. */
export function parseAmount(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? raw : null;
  let s = raw.replace(/[^\d.,]/g, "");
  if (s === "") return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) {
    s = s.replace(/\./g, "").replace(",", "."); // 31.600,00
  } else if (lastComma !== -1) {
    s = s.replace(/,/g, ""); // 1,234.50
  } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, ""); // 31.600
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function toCurrency(raw: string | null | undefined): Currency | null {
  const c = (raw ?? "").trim().toUpperCase();
  return c === "ARS" || c === "USD" ? c : null;
}

function attributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of tag.matchAll(/([a-zA-Z:_-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
    attrs[m[1].toLowerCase()] = decodeEntities(m[3] ?? m[4] ?? "");
  }
  return attrs;
}

/** Etiquetas <meta> por name/property (en minúsculas); gana la primera. */
export function metaTags(html: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attributes(m[0]);
    const key = (a.property ?? a.name ?? a.itemprop)?.toLowerCase();
    if (key && a.content !== undefined && !map.has(key)) map.set(key, a.content);
  }
  return map;
}

export function pageTitle(html: string, meta: Map<string, string> = metaTags(html)): string | null {
  const og = meta.get("og:title")?.trim();
  if (og) return og;
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = m ? decodeEntities(m[1]).replace(/\s+/g, " ").trim() : "";
  return title || null;
}

function jsonLdBlocks(html: string): unknown[] {
  const blocks: unknown[] = [];
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      blocks.push(JSON.parse(m[1].trim()));
    } catch {
      // JSON-LD inválido: se ignora.
    }
  }
  return blocks;
}

function findProduct(node: unknown): Record<string, unknown> | null {
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findProduct(item);
      if (found) return found;
    }
    return null;
  }
  if (node && typeof node === "object") {
    const obj = node as Record<string, unknown>;
    const type = obj["@type"];
    if (type === "Product" || (Array.isArray(type) && type.includes("Product"))) return obj;
    if (obj["@graph"]) return findProduct(obj["@graph"]);
  }
  return null;
}

function offerPrice(offers: unknown): { price: number; currency: Currency } | null {
  for (const o of Array.isArray(offers) ? offers : [offers]) {
    if (!o || typeof o !== "object") continue;
    const offer = o as Record<string, unknown>;
    const price = parseAmount((offer.price ?? offer.lowPrice) as string | number | undefined);
    const currency = toCurrency(offer.priceCurrency as string | undefined);
    if (price !== null && currency) return { price, currency };
  }
  return null;
}

/** Precio de las etiquetas de producto o de JSON-LD; null si la página no los trae. */
export function extractStructuredPrice(html: string): StructuredPrice | null {
  const meta = metaTags(html);
  const name = pageTitle(html, meta);

  const metaPrice = parseAmount(meta.get("product:price:amount") ?? meta.get("og:price:amount"));
  const metaCurrency = toCurrency(meta.get("product:price:currency") ?? meta.get("og:price:currency"));
  if (metaPrice !== null && metaCurrency) return { name, price: metaPrice, currency: metaCurrency };

  for (const block of jsonLdBlocks(html)) {
    const product = findProduct(block);
    const offer = product ? offerPrice(product.offers) : null;
    if (product && offer) {
      return { name: typeof product.name === "string" ? product.name : name, ...offer };
    }
  }
  return null;
}

/** URL absoluta http(s), o null para javascript:, mailto:, anclas o links rotos. */
export function absoluteUrl(href: string, baseUrl: string): string | null {
  const trimmed = href.trim();
  if (trimmed === "" || /^(javascript:|mailto:|tel:|#)/i.test(trimmed)) return null;
  try {
    const url = new URL(trimmed, baseUrl);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Texto legible de la página; cada link queda como `texto [url absoluta]`. */
export function htmlToText(html: string, baseUrl: string): string {
  let s = html
    .replace(/<(script|style|noscript|svg|head)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  s = s.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (_match, attrs: string, inner: string) => {
    const text = inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const href = attributes(`<a ${attrs}>`).href;
    const url = href ? absoluteUrl(href, baseUrl) : null;
    return url ? ` ${text} [${url}] ` : ` ${text} `;
  });
  s = s.replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/section|\/article)\b[^>]*>/gi, "\n");
  s = s.replace(/<[^>]+>/g, " ");
  s = decodeEntities(s);
  return s
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** Link pegado por el usuario → URL http(s) sin ancla; null si no es válido. */
export function normalizeSourceUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}
