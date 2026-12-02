# Seguimiento de precios de proveedores — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sección `/precios` donde se pegan links de productos o de tiendas/búsquedas (UnionTools u otras), el sistema lee los precios una vez por día, guarda el historial, avisa las subas y pasa el precio de tienda a las recomendaciones de compra.

**Architecture:** Funciones puras leen el precio de las etiquetas estándar del HTML (`product:price:*`, `og:price:*`, JSON-LD), convierten la página a texto con links, aplican `robots.txt` y comparan lecturas. Cuando no hay etiquetas (o es un listado) Gemini lee el texto. Un servicio descarga, lee y guarda en tres tablas nuevas; la página dispara la revisión diaria al abrirse.

**Tech Stack:** Next.js 16 (App Router, server actions), React 19, Supabase, `@google/genai` (`gemini-2.5-flash`), zod, Tailwind + shadcn/ui, vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-seguimiento-precios-design.md`

**Notas para quien implemente:**
- La migración `0009` la aplica **el usuario** en el SQL Editor. Pedírsela al terminar la Task 1 (no bloquea el código; sí la prueba de la Task 9). Mientras no esté aplicada, generar recomendaciones falla (Task 8 lee las tablas nuevas).
- vitest no resuelve `@/` en imports de valor: dentro de `src/lib/` usar rutas relativas; `import type` desde `@/` funciona. Los archivos con `import "server-only"` no se importan desde tests.
- Verificación: `npx vitest run`, `npx tsc --noEmit`, `npx eslint src`.
- Commits terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Rama: `seguimiento-precios` (ya creada, con el spec commiteado).

## Mapa de archivos

| Archivo | Acción | Responsabilidad |
|---|---|---|
| `supabase/migrations/0009_seguimiento_precios.sql` | Crear | Tablas, índices, RLS |
| `src/lib/supabase/types.ts` | Modificar | `PriceSource`, `TrackedProduct`, `PriceReading` |
| `src/lib/prices/html.ts` (+ test) | Crear | Montos, etiquetas, JSON-LD, texto con links, URLs |
| `src/lib/prices/robots.ts` (+ test) | Crear | Reglas de `robots.txt` |
| `src/lib/prices/changes.ts` (+ test) | Crear | Comparar lecturas, subas, vigencia, precio de tienda por artículo |
| `src/lib/prices/ai-response.ts` (+ test) | Crear | Validar y normalizar lo que devuelve Gemini |
| `src/lib/ai/gemini/read-prices.ts` | Crear | Gemini: producto sin etiquetas y listados |
| `src/lib/services/prices.ts` | Crear | Descargar, leer, guardar, listar, relacionar |
| `src/app/(app)/precios/actions.ts` | Crear | Server actions |
| `src/components/prices/*` | Crear | Formulario, revisión, selector de artículo, dejar de seguir |
| `src/app/(app)/precios/page.tsx` | Crear | Pantalla |
| `src/app/(app)/layout.tsx` | Modificar | Ítem "Precios" |
| `src/lib/recommendations/*`, `src/lib/services/recommendations.ts`, `src/components/recommendations/recommendation-view.tsx` | Modificar | Precio de tienda |

---

### Task 1: Migración y tipos

**Files:**
- Create: `supabase/migrations/0009_seguimiento_precios.sql`
- Modify: `src/lib/supabase/types.ts` (agregar al final)

- [ ] **Step 1: Migración**

```sql
-- Seguimiento de precios de proveedores: links seguidos, productos y su historial.

create table public.price_sources (
  id uuid primary key default gen_random_uuid(),
  url text not null unique,
  kind text not null check (kind in ('product', 'list')),
  last_checked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

create table public.tracked_products (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.price_sources (id) on delete cascade,
  url text not null,
  name text not null,
  currency text not null check (currency in ('ARS', 'USD')),
  current_price numeric not null,
  previous_price numeric,
  price_changed_at timestamptz,
  article_id uuid references public.articles (id) on delete set null,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (source_id, url)
);

create index tracked_products_article_idx on public.tracked_products (article_id);

create table public.price_readings (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.tracked_products (id) on delete cascade,
  price numeric not null,
  currency text not null check (currency in ('ARS', 'USD')),
  read_at timestamptz not null default now()
);

create index price_readings_product_idx on public.price_readings (product_id, read_at desc);

alter table public.price_sources enable row level security;
alter table public.tracked_products enable row level security;
alter table public.price_readings enable row level security;

create policy "authenticated_full_access" on public.price_sources for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.tracked_products for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.price_readings for all to authenticated using (true) with check (true);
```

- [ ] **Step 2: Tipos al final de `src/lib/supabase/types.ts`**

```ts

export type PriceSourceKind = "product" | "list";

export type PriceSource = {
  id: string;
  url: string;
  kind: PriceSourceKind;
  last_checked_at: string | null;
  last_error: string | null;
  created_at: string;
};

export type TrackedProduct = {
  id: string;
  source_id: string;
  url: string;
  name: string;
  currency: Currency;
  current_price: number;
  previous_price: number | null;
  price_changed_at: string | null;
  article_id: string | null;
  last_seen_at: string;
  created_at: string;
};

export type PriceReading = {
  id: string;
  product_id: string;
  price: number;
  currency: Currency;
  read_at: string;
};
```

- [ ] **Step 3: Verificar y commit**

Run: `npx tsc --noEmit`
Expected: sin errores.

```bash
git add supabase/migrations/0009_seguimiento_precios.sql src/lib/supabase/types.ts
git commit -m "feat: migración del seguimiento de precios"
```

- [ ] **Step 4: Pedirle al usuario que aplique `0009_seguimiento_precios.sql`** en el SQL Editor.

---

### Task 2: Lectura del HTML (`html`)

**Files:**
- Create: `src/lib/prices/html.ts`
- Test: `src/lib/prices/html.test.ts`

- [ ] **Step 1: Tests**

```ts
import { describe, expect, it } from "vitest";
import { extractStructuredPrice, htmlToText, normalizeSourceUrl, parseAmount } from "./html";

const UNION_PRODUCT = `<!DOCTYPE html><html><head><title>Batería | Uniontools</title>
<meta name="og:type" content="product"/>
<meta name="og:price:amount" content="31600"/>
<meta name="og:price:currency" content="ARS"/>
<meta name="product:price:amount" content="31600"/>
<meta name="product:price:currency" content="ARS"/>
<meta property="og:title" content="Batería AmpSentrix Core iPhone 13 sin flex | Repuesto"/>
</head><body><h1>Batería</h1></body></html>`;

describe("parseAmount", () => {
  it("entiende formatos de precio comunes", () => {
    expect(parseAmount("31600")).toBe(31600);
    expect(parseAmount("31600.00")).toBe(31600);
    expect(parseAmount("31.600,00")).toBe(31600);
    expect(parseAmount("$ 31.600")).toBe(31600);
    expect(parseAmount("24.99")).toBe(24.99);
    expect(parseAmount("1,234.50")).toBe(1234.5);
    expect(parseAmount(45)).toBe(45);
  });

  it("descarta lo que no es un precio", () => {
    expect(parseAmount("0")).toBeNull();
    expect(parseAmount("consultar")).toBeNull();
    expect(parseAmount(undefined)).toBeNull();
  });
});

describe("extractStructuredPrice", () => {
  it("lee las etiquetas de producto (UnionTools)", () => {
    expect(extractStructuredPrice(UNION_PRODUCT)).toEqual({
      name: "Batería AmpSentrix Core iPhone 13 sin flex | Repuesto",
      price: 31600,
      currency: "ARS",
    });
  });

  it("lee JSON-LD con @graph y offers en lista", () => {
    const html = `<html><head><title>Pantalla &amp; marco</title>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
{"@type":"Organization","name":"X"},
{"@type":"Product","name":"Pantalla iPhone 12","offers":[{"@type":"Offer","price":"24.99","priceCurrency":"USD"}]}]}</script>
</head><body></body></html>`;
    expect(extractStructuredPrice(html)).toEqual({ name: "Pantalla iPhone 12", price: 24.99, currency: "USD" });
  });

  it("sin datos estructurados devuelve null", () => {
    expect(extractStructuredPrice("<html><head><title>Hola</title></head><body>$ 1.000</body></html>")).toBeNull();
  });
});

describe("htmlToText", () => {
  it("saca scripts, conserva los links como URL absoluta", () => {
    const html = `<html><head><title>x</title></head><body>
<script>var secreto = 1;</script>
<div><a href="/producto/bat-13"><img src="a.jpg"></a><h3>Batería iPhone 13</h3><span>$31.600,00</span></div>
<div><a href="/producto/bat-12">Batería iPhone 12</a> $29.000</div>
<a href="javascript:void(0)">Ver</a>
</body></html>`;
    const text = htmlToText(html, "https://www.uniontools.com.ar/productos?q=bat");
    expect(text).toContain("[https://www.uniontools.com.ar/producto/bat-13]");
    expect(text).toContain("Batería iPhone 12 [https://www.uniontools.com.ar/producto/bat-12] $29.000");
    expect(text).not.toContain("secreto");
    expect(text).not.toContain("javascript");
  });
});

describe("normalizeSourceUrl", () => {
  it("agrega https y saca el ancla", () => {
    expect(normalizeSourceUrl("www.uniontools.com.ar/")).toBe("https://www.uniontools.com.ar/");
    expect(normalizeSourceUrl(" https://x.com/a#b ")).toBe("https://x.com/a");
  });

  it("rechaza lo que no es un link web", () => {
    expect(normalizeSourceUrl("ftp://x.com/a")).toBeNull();
    expect(normalizeSourceUrl("")).toBeNull();
  });
});
```

- [ ] **Step 2: Correr y ver que fallen**

Run: `npx vitest run src/lib/prices/html.test.ts`
Expected: FAIL — `Cannot find module './html'`.

- [ ] **Step 3: Implementar**

`src/lib/prices/html.ts`:

```ts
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
```

- [ ] **Step 4: Correr y ver que pasen**

Run: `npx vitest run src/lib/prices`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/prices
git commit -m "feat: lectura de precios desde el HTML (etiquetas, JSON-LD, texto con links)"
```

---

### Task 3: `robots.txt`

**Files:**
- Create: `src/lib/prices/robots.ts`
- Test: `src/lib/prices/robots.test.ts`

- [ ] **Step 1: Tests**

```ts
import { describe, expect, it } from "vitest";
import { isAllowedByRobots } from "./robots";

const UNION_ROBOTS = `User-agent: *
Content-Signal: search=yes, ai-input=yes, ai-train=no
Allow: /
Disallow: /api/
Disallow: /admin/
Disallow: /cuenta/
Disallow: /checkout
Disallow: /carrito
Disallow: /pedido-ok

Sitemap: https://www.uniontools.com.ar/sitemap.xml`;

describe("isAllowedByRobots", () => {
  it("UnionTools: productos y búsquedas sí, carrito y api no", () => {
    expect(isAllowedByRobots(UNION_ROBOTS, "/producto/bateria-ampsentrix-core-iphone-13")).toBe(true);
    expect(isAllowedByRobots(UNION_ROBOTS, "/productos?q=ampsentrix")).toBe(true);
    expect(isAllowedByRobots(UNION_ROBOTS, "/carrito")).toBe(false);
    expect(isAllowedByRobots(UNION_ROBOTS, "/checkout/paso-1")).toBe(false);
    expect(isAllowedByRobots(UNION_ROBOTS, "/api/precios")).toBe(false);
  });

  it("sin robots.txt o sin reglas para todos, se permite", () => {
    expect(isAllowedByRobots("", "/x")).toBe(true);
    expect(isAllowedByRobots("User-agent: Googlebot\nDisallow: /", "/x")).toBe(true);
  });

  it("gana la regla más específica", () => {
    const robots = "User-agent: *\nDisallow: /tienda\nAllow: /tienda/ofertas";
    expect(isAllowedByRobots(robots, "/tienda/ofertas/bateria")).toBe(true);
    expect(isAllowedByRobots(robots, "/tienda/otro")).toBe(false);
  });

  it("entiende * y $", () => {
    const robots = "User-agent: *\nDisallow: /*.pdf$";
    expect(isAllowedByRobots(robots, "/a/lista.pdf")).toBe(false);
    expect(isAllowedByRobots(robots, "/a/lista.pdf?x=1")).toBe(true);
  });
});
```

- [ ] **Step 2: Correr y ver que fallen**

Run: `npx vitest run src/lib/prices/robots.test.ts`
Expected: FAIL — `Cannot find module './robots'`.

- [ ] **Step 3: Implementar**

`src/lib/prices/robots.ts`:

```ts
type Rule = { allow: boolean; pattern: string };

/** Reglas de los grupos `User-agent: *` (no usamos un nombre de robot propio). */
function rulesForEveryone(robotsTxt: string): Rule[] {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let current: { agents: string[]; rules: Rule[] } | null = null;
  let lastWasAgent = false;

  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if ((field === "allow" || field === "disallow") && current && value !== "") {
        current.rules.push({ allow: field === "allow", pattern: value });
      }
    }
  }
  return groups.filter((g) => g.agents.includes("*")).flatMap((g) => g.rules);
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = new RegExp(`^${body.split("*").map(escapeRegex).join(".*")}${anchored ? "$" : ""}`);
  return regex.test(path);
}

/** ¿La ruta (path + query) se puede leer? Gana la regla más larga; en empate, Allow. */
export function isAllowedByRobots(robotsTxt: string, path: string): boolean {
  let best: Rule | null = null;
  for (const rule of rulesForEveryone(robotsTxt)) {
    if (!matches(rule.pattern, path)) continue;
    if (
      !best ||
      rule.pattern.length > best.pattern.length ||
      (rule.pattern.length === best.pattern.length && rule.allow)
    ) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}
```

- [ ] **Step 4: Correr y ver que pasen**

Run: `npx vitest run src/lib/prices`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/prices/robots.ts src/lib/prices/robots.test.ts
git commit -m "feat: respetar robots.txt al leer páginas de proveedores"
```

---

### Task 4: Cambios, subas y vigencia (`changes`)

**Files:**
- Create: `src/lib/prices/changes.ts`
- Test: `src/lib/prices/changes.test.ts`

- [ ] **Step 1: Tests**

```ts
import { describe, expect, it } from "vitest";
import {
  cheapestByArticle,
  diffReading,
  isCheckDue,
  priceIncreases,
  wasSeenInLastCheck,
} from "./changes";

describe("diffReading", () => {
  it("producto nuevo, sin cambio y con cambio", () => {
    expect(diffReading(null, { price: 100, currency: "ARS" })).toEqual({ kind: "new" });
    expect(diffReading({ current_price: 100, currency: "ARS" }, { price: 100, currency: "ARS" })).toEqual({
      kind: "same",
    });
    expect(diffReading({ current_price: 100, currency: "ARS" }, { price: 120, currency: "ARS" })).toEqual({
      kind: "changed",
      previousPrice: 100,
    });
  });

  it("si cambia la moneda no hay precio anterior comparable", () => {
    expect(diffReading({ current_price: 100, currency: "ARS" }, { price: 20, currency: "USD" })).toEqual({
      kind: "changed",
      previousPrice: null,
    });
  });
});

describe("priceIncreases", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const base = { price_changed_at: "2026-12-09T10:00:00Z" };

  it("subas de los últimos 7 días, de mayor a menor porcentaje", () => {
    const result = priceIncreases(
      [
        { id: "a", current_price: 110, previous_price: 100, ...base },
        { id: "b", current_price: 150, previous_price: 100, ...base },
        { id: "c", current_price: 90, previous_price: 100, ...base },
        { id: "d", current_price: 200, previous_price: null, ...base },
        { id: "e", current_price: 200, previous_price: 100, price_changed_at: "2026-11-20T10:00:00Z" },
      ],
      now
    );
    expect(result.map((p) => [p.id, p.changePct])).toEqual([
      ["b", 50],
      ["a", 10],
    ]);
  });
});

describe("isCheckDue", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");

  it("sin links no hay nada que revisar", () => {
    expect(isCheckDue([], now)).toBe(false);
  });

  it("revisa si algún link nunca se revisó o tiene más de un día", () => {
    expect(isCheckDue(["2026-12-10T08:00:00Z", null], now)).toBe(true);
    expect(isCheckDue(["2026-12-09T11:00:00Z"], now)).toBe(true);
    expect(isCheckDue(["2026-12-10T08:00:00Z"], now)).toBe(false);
  });
});

describe("wasSeenInLastCheck", () => {
  it("compara la última vez que apareció con la última revisión", () => {
    expect(wasSeenInLastCheck("2026-12-10T08:00:00.000Z", "2026-12-10T08:00:00+00:00")).toBe(true);
    expect(wasSeenInLastCheck("2026-12-09T08:00:00Z", "2026-12-10T08:00:00Z")).toBe(false);
  });
});

describe("cheapestByArticle", () => {
  it("el más barato por artículo, prefiriendo pesos", () => {
    const result = cheapestByArticle([
      { article_id: "a1", current_price: 35000, currency: "ARS" },
      { article_id: "a1", current_price: 31600, currency: "ARS" },
      { article_id: "a1", current_price: 20, currency: "USD" },
      { article_id: "a2", current_price: 25, currency: "USD" },
      { article_id: null, current_price: 1, currency: "ARS" },
    ]);
    expect(Object.fromEntries(result)).toEqual({
      a1: { amount: 31600, currency: "ARS" },
      a2: { amount: 25, currency: "USD" },
    });
  });
});
```

- [ ] **Step 2: Correr y ver que fallen**

Run: `npx vitest run src/lib/prices/changes.test.ts`
Expected: FAIL — `Cannot find module './changes'`.

- [ ] **Step 3: Implementar**

`src/lib/prices/changes.ts`:

```ts
import type { Currency } from "@/lib/supabase/types";

const DAY_MS = 24 * 60 * 60 * 1000;

export type ReadingDiff = { kind: "new" } | { kind: "same" } | { kind: "changed"; previousPrice: number | null };

/** Compara la lectura nueva con lo guardado. Si cambió la moneda, no hay anterior comparable. */
export function diffReading(
  existing: { current_price: number; currency: Currency } | null,
  reading: { price: number; currency: Currency }
): ReadingDiff {
  if (!existing) return { kind: "new" };
  if (existing.currency !== reading.currency) return { kind: "changed", previousPrice: null };
  if (existing.current_price === reading.price) return { kind: "same" };
  return { kind: "changed", previousPrice: existing.current_price };
}

export function changePct(previous: number, current: number): number {
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** Productos que subieron de precio en los últimos 7 días, de mayor a menor suba. */
export function priceIncreases<
  T extends { current_price: number; previous_price: number | null; price_changed_at: string | null },
>(products: T[], nowMs: number = Date.now()): (T & { changePct: number })[] {
  return products
    .filter(
      (p) =>
        p.previous_price !== null &&
        p.previous_price > 0 &&
        p.current_price > p.previous_price &&
        p.price_changed_at !== null &&
        nowMs - Date.parse(p.price_changed_at) <= 7 * DAY_MS
    )
    .map((p) => ({ ...p, changePct: changePct(p.previous_price as number, p.current_price) }))
    .sort((a, b) => b.changePct - a.changePct);
}

/** True si algún link nunca se revisó o su última revisión tiene más de un día. */
export function isCheckDue(lastChecks: (string | null)[], nowMs: number = Date.now()): boolean {
  return lastChecks.some((c) => c === null || nowMs - Date.parse(c) > DAY_MS);
}

/** En un listado: ¿el producto apareció en la última revisión del link? */
export function wasSeenInLastCheck(lastSeenAt: string, lastCheckedAt: string | null): boolean {
  return lastCheckedAt === null || Date.parse(lastSeenAt) >= Date.parse(lastCheckedAt);
}

/** Precio de tienda por artículo: el más barato; entre monedas distintas, se prefiere pesos. */
export function cheapestByArticle(
  products: { article_id: string | null; current_price: number; currency: Currency }[]
): Map<string, { amount: number; currency: Currency }> {
  const result = new Map<string, { amount: number; currency: Currency }>();
  for (const p of products) {
    if (!p.article_id) continue;
    const best = result.get(p.article_id);
    const better =
      !best || (p.currency === best.currency ? p.current_price < best.amount : p.currency === "ARS");
    if (better) result.set(p.article_id, { amount: p.current_price, currency: p.currency });
  }
  return result;
}
```

- [ ] **Step 4: Correr y ver que pasen**

Run: `npx vitest run src/lib/prices`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/prices/changes.ts src/lib/prices/changes.test.ts
git commit -m "feat: detección de cambios y subas de precio"
```

---

### Task 5: Lectura con Gemini

**Files:**
- Create: `src/lib/prices/ai-response.ts`
- Test: `src/lib/prices/ai-response.test.ts`
- Create: `src/lib/ai/gemini/read-prices.ts`

- [ ] **Step 1: Tests**

```ts
import { describe, expect, it } from "vitest";
import { parseListResponse, parseProductResponse } from "./ai-response";

const PAGE = "https://www.uniontools.com.ar/productos?q=bateria";

describe("parseProductResponse", () => {
  it("devuelve la lectura con la URL de la página", () => {
    expect(
      parseProductResponse(
        JSON.stringify({ found: true, name: " Batería iPhone 13 ", price: 31600, currency: "ars" }),
        PAGE
      )
    ).toEqual({ url: PAGE, name: "Batería iPhone 13", price: 31600, currency: "ARS" });
  });

  it("sin precio encontrado devuelve null", () => {
    expect(parseProductResponse(JSON.stringify({ found: false }), PAGE)).toBeNull();
    expect(
      parseProductResponse(JSON.stringify({ found: true, name: "X", price: 0, currency: "ARS" }), PAGE)
    ).toBeNull();
  });
});

describe("parseListResponse", () => {
  it("resuelve URLs relativas y descarta repetidos, monedas raras y precios inválidos", () => {
    const result = parseListResponse(
      JSON.stringify({
        products: [
          { name: "Batería iPhone 13", price: 31600, currency: "ARS", url: "/producto/bat-13" },
          { name: "Batería iPhone 13 (repetida)", price: 31600, currency: "ARS", url: "/producto/bat-13" },
          { name: "Batería iPhone 12", price: 29000, currency: "EUR", url: "/producto/bat-12" },
          { name: "Batería iPhone 11", price: 0, currency: "ARS", url: "/producto/bat-11" },
          { name: "Pantalla iPhone 11", price: 25, currency: "USD", url: "https://otra.com/p/1" },
        ],
      }),
      PAGE
    );
    expect(result).toEqual([
      { url: "https://www.uniontools.com.ar/producto/bat-13", name: "Batería iPhone 13", price: 31600, currency: "ARS" },
      { url: "https://otra.com/p/1", name: "Pantalla iPhone 11", price: 25, currency: "USD" },
    ]);
  });
});
```

- [ ] **Step 2: Correr y ver que fallen**

Run: `npx vitest run src/lib/prices/ai-response.test.ts`
Expected: FAIL — `Cannot find module './ai-response'`.

- [ ] **Step 3: Implementar `ai-response.ts`**

```ts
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
```

- [ ] **Step 4: Correr y ver que pasen**

Run: `npx vitest run src/lib/prices`
Expected: PASS.

- [ ] **Step 5: Implementar la llamada a Gemini**

`src/lib/ai/gemini/read-prices.ts`:

```ts
import "server-only";
import { Type } from "@google/genai";
import { getGeminiClient } from "./client";
import { parseListResponse, parseProductResponse, type PageReading } from "@/lib/prices/ai-response";

const MODEL = "gemini-2.5-flash";
const MAX_TEXT = 60_000;

const PRODUCT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    found: { type: Type.BOOLEAN },
    name: { type: Type.STRING, nullable: true },
    price: { type: Type.NUMBER, nullable: true },
    currency: { type: Type.STRING, nullable: true },
  },
  required: ["found"],
};

const LIST_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    products: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          price: { type: Type.NUMBER },
          currency: { type: Type.STRING },
          url: { type: Type.STRING },
        },
        required: ["name", "price", "currency", "url"],
      },
    },
  },
  required: ["products"],
};

const PRICE_RULES = `Los precios de tiendas argentinas se escriben como "$31.600,00" (punto de
miles, coma decimal): devolvé el número 31600. "currency" es "ARS" para pesos o "USD"
para dólares (US$, USD, u$s). Si hay precio de lista y precio de oferta, usá el que se
paga (el de oferta). No inventes precios: si no está, no lo pongas.`;

async function ask(prompt: string, schema: object): Promise<string> {
  const response = await getGeminiClient().models.generateContent({
    model: MODEL,
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: { responseMimeType: "application/json", responseSchema: schema },
  });
  return response.text ?? "{}";
}

/** Página de un solo producto sin etiquetas de precio: Gemini lee el texto. */
export async function readProductWithAi(text: string, url: string): Promise<PageReading | null> {
  const prompt = `Este es el texto de la página de UN producto de una tienda online.
Devolvé su nombre y su precio. Si la página no muestra un precio, devolvé found: false.
${PRICE_RULES}

Página: ${url}
---
${text.slice(0, MAX_TEXT)}`;
  return parseProductResponse(await ask(prompt, PRODUCT_SCHEMA), url);
}

/** Listado (tienda, categoría o búsqueda): Gemini devuelve cada producto con precio. */
export async function readListWithAi(text: string, url: string): Promise<PageReading[]> {
  const prompt = `Este es el texto de un listado de productos de una tienda online (una
categoría o una búsqueda). Los links aparecen como "texto [url]". Devolvé cada producto
que muestre precio, con su nombre, precio, moneda y la URL de SU página (la [url] que
acompaña al producto). Ignorá menús, banners y productos sin precio.
${PRICE_RULES}

Página: ${url}
---
${text.slice(0, MAX_TEXT)}`;
  return parseListResponse(await ask(prompt, LIST_SCHEMA), url);
}
```

- [ ] **Step 6: Verificar y commit**

Run: `npx tsc --noEmit && npx eslint src/lib`
Expected: sin errores.

```bash
git add src/lib/prices/ai-response.ts src/lib/prices/ai-response.test.ts src/lib/ai/gemini/read-prices.ts
git commit -m "feat: lectura de precios con Gemini para listados y páginas sin etiquetas"
```

---

### Task 6: Servicio de precios

**Files:**
- Create: `src/lib/services/prices.ts`

- [ ] **Step 1: Escribir el servicio**

```ts
import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Currency, PriceSource, PriceSourceKind, TrackedProduct } from "@/lib/supabase/types";
import { extractStructuredPrice, htmlToText } from "@/lib/prices/html";
import { isAllowedByRobots } from "@/lib/prices/robots";
import { cheapestByArticle, diffReading } from "@/lib/prices/changes";
import type { PageReading } from "@/lib/prices/ai-response";
import { readListWithAi, readProductWithAi } from "@/lib/ai/gemini/read-prices";

const USER_AGENT = "Mozilla/5.0 (compatible; ITeraPrecios/1.0)";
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
    headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml" },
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
```

- [ ] **Step 2: Verificar y commit**

Run: `npx tsc --noEmit && npx eslint src/lib/services`
Expected: sin errores.

```bash
git add src/lib/services/prices.ts
git commit -m "feat: servicio de seguimiento de precios"
```

---

### Task 7: Pantalla `/precios`

**Files:**
- Create: `src/app/(app)/precios/actions.ts`
- Create: `src/components/prices/add-source-form.tsx`
- Create: `src/components/prices/price-checker.tsx`
- Create: `src/components/prices/product-article-select.tsx`
- Create: `src/components/prices/delete-source-button.tsx`
- Create: `src/app/(app)/precios/page.tsx`
- Modify: `src/app/(app)/layout.tsx`

- [ ] **Step 1: Server actions**

`src/app/(app)/precios/actions.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import { addSource, checkAllSources, deleteSource, linkProduct } from "@/lib/services/prices";
import { normalizeSourceUrl } from "@/lib/prices/html";
import type { PriceSourceKind } from "@/lib/supabase/types";

export async function addSourceAction(input: {
  url: string;
  kind: PriceSourceKind;
  articleId: string | null;
}): Promise<{ error: string | null }> {
  const url = normalizeSourceUrl(input.url);
  if (!url) return { error: "Pegá un link válido (por ejemplo https://www.uniontools.com.ar/...)." };
  if (input.kind !== "product" && input.kind !== "list") return { error: "Elegí el tipo de link." };

  let result: { error: string | null };
  try {
    result = await addSource({ url, kind: input.kind, articleId: input.kind === "product" ? input.articleId : null });
  } catch (err) {
    console.error("[precios] no se pudo agregar el link:", err);
    return { error: "No se pudo agregar el link. Probá de nuevo." };
  }
  revalidatePath("/precios");
  return result;
}

export async function checkPricesAction(): Promise<{ error: string | null; failed: number }> {
  try {
    const { failed } = await checkAllSources();
    revalidatePath("/precios");
    return { error: null, failed };
  } catch (err) {
    console.error("[precios] no se pudo revisar:", err);
    return { error: "No se pudieron revisar los precios. Probá de nuevo.", failed: 0 };
  }
}

export async function linkProductAction(productId: string, articleId: string | null): Promise<void> {
  await linkProduct(productId, articleId);
  revalidatePath("/precios");
}

export async function deleteSourceAction(id: string): Promise<void> {
  await deleteSource(id);
  revalidatePath("/precios");
}
```

- [ ] **Step 2: Formulario para agregar links**

`src/components/prices/add-source-form.tsx`:

```tsx
"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addSourceAction } from "@/app/(app)/precios/actions";
import type { PriceSourceKind } from "@/lib/supabase/types";

export type ArticleOption = { id: string; name: string };

export const selectClass =
  "h-9 rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function AddSourceForm({ articles }: { articles: ArticleOption[] }) {
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState<PriceSourceKind>("product");
  const [articleId, setArticleId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      setError(null);
      const result = await addSourceAction({ url, kind, articleId: articleId || null });
      if (result.error) setError(result.error);
      else {
        setUrl("");
        setArticleId("");
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="source_url">Link</Label>
        <Input
          id="source_url"
          placeholder="https://www.uniontools.com.ar/producto/..."
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="source_kind">Tipo</Label>
          <select
            id="source_kind"
            className={selectClass}
            value={kind}
            onChange={(e) => setKind(e.target.value as PriceSourceKind)}
          >
            <option value="product">Un producto</option>
            <option value="list">Tienda o búsqueda</option>
          </select>
        </div>
        {kind === "product" && (
          <div className="space-y-1">
            <Label htmlFor="source_article">Artículo del stock (opcional)</Label>
            <select
              id="source_article"
              className={selectClass}
              value={articleId}
              onChange={(e) => setArticleId(e.target.value)}
            >
              <option value="">Ninguno</option>
              {articles.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <Button type="submit" disabled={pending || url.trim() === ""}>
          {pending ? "Leyendo la página…" : "Agregar"}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </form>
  );
}
```

- [ ] **Step 3: Revisión (botón + automática)**

`src/components/prices/price-checker.tsx`:

```tsx
"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { checkPricesAction } from "@/app/(app)/precios/actions";

/** Botón "Revisar ahora"; con autoStart revisa solo al abrir la página. */
export function PriceChecker({ autoStart }: { autoStart: boolean }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const started = useRef(false);

  const check = useCallback(() => {
    startTransition(async () => {
      setMessage(null);
      const result = await checkPricesAction();
      if (result.error) setMessage(result.error);
      else if (result.failed > 0) {
        setMessage(`${result.failed} link(s) no se pudieron leer: mirá el detalle abajo.`);
      }
    });
  }, []);

  useEffect(() => {
    // El ref evita una segunda revisión (StrictMode monta dos veces en desarrollo).
    if (autoStart && !started.current) {
      started.current = true;
      check();
    }
  }, [autoStart, check]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button onClick={check} disabled={pending}>
        {pending ? "Revisando precios…" : "Revisar ahora"}
      </Button>
      {message && <span className="text-sm text-destructive">{message}</span>}
    </div>
  );
}
```

- [ ] **Step 4: Selector de artículo y botón de dejar de seguir**

`src/components/prices/product-article-select.tsx`:

```tsx
"use client";

import { useTransition } from "react";
import { linkProductAction } from "@/app/(app)/precios/actions";
import { selectClass, type ArticleOption } from "./add-source-form";

export function ProductArticleSelect({
  productId,
  articleId,
  articles,
}: {
  productId: string;
  articleId: string | null;
  articles: ArticleOption[];
}) {
  const [pending, startTransition] = useTransition();

  return (
    <select
      aria-label="Artículo del stock"
      className={`${selectClass} max-w-56`}
      value={articleId ?? ""}
      disabled={pending}
      onChange={(e) => {
        const value = e.target.value || null;
        startTransition(() => linkProductAction(productId, value));
      }}
    >
      <option value="">Sin relacionar</option>
      {articles.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name}
        </option>
      ))}
    </select>
  );
}
```

`src/components/prices/delete-source-button.tsx`:

```tsx
"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { deleteSourceAction } from "@/app/(app)/precios/actions";

export function DeleteSourceButton({ sourceId }: { sourceId: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleDelete() {
    startTransition(async () => {
      setError(null);
      try {
        await deleteSourceAction(sourceId);
        setOpen(false);
      } catch (err) {
        console.error("[precios] no se pudo dejar de seguir:", err);
        setError("No se pudo borrar el link. Probá de nuevo.");
      }
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="sm">
          Dejar de seguir
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Dejar de seguir este link?</AlertDialogTitle>
          <AlertDialogDescription>
            Se borran sus productos y el historial de precios guardado.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
          <Button variant="destructive" onClick={handleDelete} disabled={pending}>
            {pending ? "Borrando..." : "Sí, dejar de seguir"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
```

- [ ] **Step 5: Página**

`src/app/(app)/precios/page.tsx`:

```tsx
import { listTrackedSources } from "@/lib/services/prices";
import { listArticles } from "@/lib/services/stock";
import { isCheckDue, priceIncreases, wasSeenInLastCheck } from "@/lib/prices/changes";
import { formatMoney } from "@/lib/finance/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AddSourceForm } from "@/components/prices/add-source-form";
import { PriceChecker } from "@/components/prices/price-checker";
import { ProductArticleSelect } from "@/components/prices/product-article-select";
import { DeleteSourceButton } from "@/components/prices/delete-source-button";

const dateTime = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Argentina/Buenos_Aires",
});

function host(url: string): string {
  return new URL(url).host.replace(/^www\./, "");
}

export default async function PreciosPage() {
  const [sources, articles] = await Promise.all([listTrackedSources(), listArticles()]);
  const articleOptions = articles.map((a) => ({ id: a.id, name: a.name }));
  const increases = priceIncreases(sources.flatMap((s) => s.products));
  const lastChecks = sources.map((s) => s.last_checked_at);
  const lastCheck = lastChecks.filter((c): c is string => c !== null).sort().at(-1) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Precios de proveedores</h1>
          <p className="text-sm text-muted-foreground">
            {lastCheck ? `Última revisión: ${dateTime.format(new Date(lastCheck))}` : "Todavía no se revisó nada."}
          </p>
        </div>
        {sources.length > 0 && <PriceChecker autoStart={isCheckDue(lastChecks)} />}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Agregar link</CardTitle>
        </CardHeader>
        <CardContent>
          <AddSourceForm articles={articleOptions} />
        </CardContent>
      </Card>

      {increases.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Subieron de precio (últimos 7 días)</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead className="text-right">Antes</TableHead>
                  <TableHead className="text-right">Ahora</TableHead>
                  <TableHead className="text-right">Suba</TableHead>
                  <TableHead>Tu última compra</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {increases.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <a href={p.url} target="_blank" rel="noreferrer" className="hover:underline">
                        {p.name}
                      </a>
                      <div className="text-xs text-muted-foreground">{host(p.url)}</div>
                    </TableCell>
                    <TableCell className="text-right">{formatMoney(p.previous_price as number, p.currency)}</TableCell>
                    <TableCell className="text-right">{formatMoney(p.current_price, p.currency)}</TableCell>
                    <TableCell className="text-right font-medium text-destructive">+{p.changePct}%</TableCell>
                    <TableCell className="text-sm">
                      {p.article?.last_cost_amount != null && p.article.last_cost_currency
                        ? formatMoney(p.article.last_cost_amount, p.article.last_cost_currency)
                        : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {sources.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Pegá el link de un producto o de una búsqueda (por ejemplo en UnionTools) para empezar a seguir sus
          precios.
        </p>
      )}

      {sources.map((source) => (
        <Card key={source.id}>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="text-base">
                {source.kind === "product" ? "Producto" : "Tienda o búsqueda"} · {host(source.url)}
              </CardTitle>
              <a
                href={source.url}
                target="_blank"
                rel="noreferrer"
                className="block truncate text-xs text-muted-foreground hover:underline"
              >
                {source.url}
              </a>
              {source.last_error && <p className="mt-1 text-sm text-destructive">{source.last_error}</p>}
            </div>
            <DeleteSourceButton sourceId={source.id} />
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead className="text-right">Precio</TableHead>
                  <TableHead className="text-right">Variación</TableHead>
                  <TableHead>Artículo del stock</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {source.products.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-6 text-center text-muted-foreground">
                      Sin productos leídos.
                    </TableCell>
                  </TableRow>
                )}
                {source.products.map((p) => {
                  const seen = source.last_error !== null || wasSeenInLastCheck(p.last_seen_at, source.last_checked_at);
                  const variation =
                    p.previous_price !== null && p.previous_price > 0
                      ? Math.round(((p.current_price - p.previous_price) / p.previous_price) * 1000) / 10
                      : null;
                  return (
                    <TableRow key={p.id} className={seen ? "" : "text-muted-foreground"}>
                      <TableCell>
                        <a href={p.url} target="_blank" rel="noreferrer" className="hover:underline">
                          {p.name}
                        </a>
                        {!seen && <div className="text-xs">No apareció en la última revisión</div>}
                        {p.readings.length > 1 && (
                          <details className="text-xs text-muted-foreground">
                            <summary className="cursor-pointer">Historial</summary>
                            <ul className="mt-1 space-y-0.5">
                              {p.readings.map((r) => (
                                <li key={r.read_at}>
                                  {dateTime.format(new Date(r.read_at))}: {formatMoney(r.price, r.currency)}
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {formatMoney(p.current_price, p.currency)}
                      </TableCell>
                      <TableCell
                        className={`text-right whitespace-nowrap ${
                          variation === null ? "" : variation > 0 ? "text-destructive" : "text-emerald-600"
                        }`}
                      >
                        {variation === null ? "—" : `${variation > 0 ? "+" : ""}${variation}%`}
                      </TableCell>
                      <TableCell>
                        <ProductArticleSelect productId={p.id} articleId={p.article_id} articles={articleOptions} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
```

- [ ] **Step 6: Ítem en el menú**

En `src/app/(app)/layout.tsx`, reemplazar:

```tsx
  { href: "/recomendaciones", label: "Recomendaciones" },
```

por:

```tsx
  { href: "/recomendaciones", label: "Recomendaciones" },
  { href: "/precios", label: "Precios" },
```

- [ ] **Step 7: Verificar y commit**

Run: `npx vitest run && npx tsc --noEmit && npx eslint src`
Expected: todo pasa. Si eslint marca algo en `page.tsx` por funciones impuras en el render (`priceIncreases`/`isCheckDue` usan `Date.now()` por defecto), está bien porque se llaman como funciones normales; si igual lo marca, pasar el cálculo a una función fuera del componente.

```bash
git add "src/app/(app)/precios" src/components/prices "src/app/(app)/layout.tsx"
git commit -m "feat: pantalla de precios de proveedores"
```

---

### Task 8: Precio de tienda en las recomendaciones

**Files:**
- Modify: `src/lib/recommendations/types.ts`
- Modify: `src/lib/recommendations/finalize.ts`, `finalize.test.ts`
- Modify: `src/lib/recommendations/advisor-prompt.ts`, `advisor-prompt.test.ts`
- Modify: `src/lib/services/recommendations.ts`
- Modify: `src/components/recommendations/recommendation-view.tsx`

- [ ] **Step 1: Tipos**

En `src/lib/recommendations/types.ts`, en `ArticleStats` reemplazar:

```ts
  consumed90d: number;
  consumed365d: number;
};
```

por:

```ts
  consumed90d: number;
  consumed365d: number;
  /** Precio actual en la tienda de un proveedor (productos relacionados en /precios). */
  storePrice?: { amount: number; currency: Currency } | null;
};
```

y en `RecommendationLine` reemplazar:

```ts
  costArs: number | null;
  withinBudget: boolean;
};
```

por:

```ts
  costArs: number | null;
  withinBudget: boolean;
  /** Ausente en recomendaciones guardadas antes del seguimiento de precios. */
  storePrice?: { amount: number; currency: Currency } | null;
};
```

- [ ] **Step 2: Tests (actualizar y agregar)**

En `src/lib/recommendations/finalize.test.ts`, en el test "ordena por prioridad, calcula costos y corta por presupuesto", agregar `storePrice: null,` después de cada `withinBudget: ...,` (las tres filas esperadas). Y agregar al final del `describe("finalizeRecommendation")`:

```ts
  it("pasa el precio de tienda del artículo a la fila", () => {
    const withStore = finalizeRecommendation({
      output: { summary: "", items: [{ article_id: "a2", quantity: 1, priority: "urgente", reason: "" }], missing: [] },
      stats: [{ ...stats[1], storePrice: { amount: 52000, currency: "ARS" } }],
      budgetArs: 0,
      dolarVenta: null,
      priceAlerts: [],
    });
    expect(withStore.lines[0].storePrice).toEqual({ amount: 52000, currency: "ARS" });
  });
```

En `src/lib/recommendations/advisor-prompt.test.ts`, en el artículo de `buildAdvisorPrompt` agregar `storePrice: { amount: 31600, currency: "ARS" },` después de `consumed365d: 1,`, y agregar la expectativa:

```ts
    expect(prompt).toContain('"precio_tienda":"ARS 31600"');
```

- [ ] **Step 3: Correr y ver que fallen**

Run: `npx vitest run src/lib/recommendations`
Expected: FAIL (falta `storePrice` en las filas y `precio_tienda` en el prompt).

- [ ] **Step 4: Implementar**

En `src/lib/recommendations/finalize.ts`, reemplazar:

```ts
      unitCost: price ? { amount: price.amount, currency: price.currency } : null,
      costArs,
    });
```

por:

```ts
      unitCost: price ? { amount: price.amount, currency: price.currency } : null,
      costArs,
      storePrice: stat.storePrice ?? null,
    });
```

En `src/lib/recommendations/advisor-prompt.ts`, reemplazar:

```ts
        consumo_real_12m: a.consumed365d,
      })
```

por:

```ts
        consumo_real_12m: a.consumed365d,
        precio_tienda: a.storePrice ? `${a.storePrice.currency} ${a.storePrice.amount}` : null,
      })
```

y reemplazar:

```ts
- "summary": 3 a 5 líneas en español rioplatense con lo más importante. No calcules
  totales de plata: los calcula el sistema.
```

por:

```ts
- "summary": 3 a 5 líneas en español rioplatense con lo más importante. No calcules
  totales de plata: los calcula el sistema.

"precio_tienda" es el precio actual en la página de un proveedor (si se sigue). Si es
bastante más alto que el último precio de compra, mencionalo en el motivo.
```

- [ ] **Step 5: Correr y ver que pasen**

Run: `npx vitest run src/lib/recommendations`
Expected: PASS.

- [ ] **Step 6: Servicio de recomendaciones**

En `src/lib/services/recommendations.ts`, agregar el import:

```ts
import { storePricesByArticle } from "@/lib/services/prices";
```

reemplazar:

```ts
  const [articlesRes, movementsRes, jobsRes, accounts, rate] = await Promise.all([
```

por:

```ts
  const [articlesRes, movementsRes, jobsRes, accounts, rate, storePrices] = await Promise.all([
```

reemplazar:

```ts
    listAccounts(),
    getTodayExchangeRate(),
  ]);
```

por:

```ts
    listAccounts(),
    getTodayExchangeRate(),
    storePricesByArticle(),
  ]);
```

y reemplazar:

```ts
    articles: buildArticleStats(articles, movements, today),
```

por:

```ts
    articles: buildArticleStats(articles, movements, today).map((s) => ({
      ...s,
      storePrice: storePrices.get(s.id) ?? null,
    })),
```

- [ ] **Step 7: Vista**

En `src/components/recommendations/recommendation-view.tsx`, reemplazar:

```tsx
                    <TableCell className="text-sm">{line.reason}</TableCell>
```

por:

```tsx
                    <TableCell className="text-sm">
                      {line.reason}
                      {line.storePrice && (
                        <div className="text-xs text-muted-foreground">
                          Hoy en la tienda: {formatMoney(line.storePrice.amount, line.storePrice.currency)} c/u
                        </div>
                      )}
                    </TableCell>
```

- [ ] **Step 8: Verificar y commit**

Run: `npx vitest run && npx tsc --noEmit && npx eslint src`
Expected: todo pasa.

```bash
git add src/lib/recommendations src/lib/services/recommendations.ts src/components/recommendations/recommendation-view.tsx
git commit -m "feat: precio de tienda en las recomendaciones de compra"
```

---

### Task 9: Prueba en la app (con el usuario)

Requiere `0009_seguimiento_precios.sql` aplicada.

- [ ] **Step 1:** En **Precios**, agregar como producto `https://www.uniontools.com.ar/producto/bateria-ampsentrix-core-iphone-13`, relacionado con el artículo de batería de iPhone 13 si existe → aparece con $31.600 (o su precio actual).
- [ ] **Step 2:** Agregar como tienda o búsqueda `https://www.uniontools.com.ar/buscar?q=ampsentrix` → aparecen hasta 30 productos con nombre, precio y link correctos (comparar 2 o 3 con la página).
- [ ] **Step 3:** Agregar un link de otra tienda que les interese, para ver que el lector general funciona.
- [ ] **Step 4:** Agregar el mismo link dos veces → "Ese link ya está en seguimiento."
- [ ] **Step 5:** Recargar la página: no revisa sola (se revisó hace menos de un día). "Revisar ahora" funciona.
- [ ] **Step 6:** Relacionar un producto con un artículo desde la lista; generar una recomendación y ver "Hoy en la tienda" en ese artículo.
- [ ] **Step 7:** Dejar de seguir un link → desaparece con sus productos.
- [ ] **Step 8:** Ajustar lo que haga falta; si todo está bien, ofrecer merge a `master`.
