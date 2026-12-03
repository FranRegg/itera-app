# Precios automáticos de accesorios — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que los artículos con margen (por categoría o propio) tengan precio de venta calculado (costo × margen, USD a blue + ajuste, redondeo hacia arriba) que se recalcula una vez por día, al confirmar facturas y al cambiar márgenes, y se sube a WooCommerce.

**Architecture:** Lógica pura en `src/lib/pricing/` (testeada con vitest). Servicio de servidor `src/lib/services/pricing.ts` que lee datos, recalcula y llama al `publishArticle` existente. UI: pestaña "Márgenes" en `/precios`, campo de margen en la ficha del artículo, y un runner cliente en el layout que dispara el recálculo diario.

**Tech Stack:** Next.js 16 (server actions), Supabase (cliente sin tipos generados: se castea a los tipos de `src/lib/supabase/types.ts`), Gemini (`@google/genai`, JSON mode), shadcn Tabs, vitest.

Spec: `docs/superpowers/specs/2026-12-03-precios-automaticos-accesorios-design.md`. Rama: `precios-automaticos`.

Notas del entorno: los archivos del repo usan CRLF; el dev server de Turbopack puede servir código viejo tras editar por script (ver memoria `dev-server-windows`).

---

## File Structure

- Create `supabase/migrations/0013_precios_automaticos.sql`
- Modify `src/lib/supabase/types.ts` (Category, Article, ExchangeRate, PricingSettings, PricingRunSummary)
- Create `src/lib/pricing/auto-price.ts` + `auto-price.test.ts` — fórmula y helpers puros
- Modify `src/lib/fx/get-rate.ts` — `getTodayBlueSell()`
- Create `src/lib/services/pricing.ts` — settings, márgenes, recálculo, aplicar categorías
- Create `src/lib/ai/gemini/suggest-categories.ts`
- Create `src/app/(app)/precios/pricing-actions.ts` — server actions de márgenes
- Modify `src/app/(app)/facturas/actions.ts` — recalcular tras confirmar
- Create `src/components/layout/auto-price-runner.tsx`; Modify `src/app/(app)/layout.tsx`
- Create `src/components/prices/margins-panel.tsx`, `src/components/prices/category-suggestions.tsx`
- Modify `src/app/(app)/precios/page.tsx` — pestañas
- Modify `src/components/stock/online-sale-section.tsx`, `src/app/(app)/stock/actions.ts`, `src/app/(app)/stock/[id]/page.tsx`

---

### Task 1: Migración y tipos

**Files:** Create `supabase/migrations/0013_precios_automaticos.sql`; Modify `src/lib/supabase/types.ts`

- [ ] **Step 1: Migración**

```sql
-- Precios automáticos de accesorios: márgenes, dólar blue y ajustes.
alter table public.categories add column margin_pct numeric check (margin_pct >= 0);
alter table public.articles add column margin_pct numeric check (margin_pct >= 0);
alter table public.exchange_rates add column blue_buy numeric;
alter table public.exchange_rates add column blue_sell numeric;

create table public.pricing_settings (
  id boolean primary key default true check (id),
  blue_offset numeric not null default 20 check (blue_offset >= 0),
  rounding numeric not null default 1000 check (rounding > 0),
  last_run_at timestamptz,
  last_run_summary jsonb
);
insert into public.pricing_settings (id) values (true) on conflict do nothing;

alter table public.pricing_settings enable row level security;
create policy "authenticated_full_access" on public.pricing_settings
  for all to authenticated using (true) with check (true);
```

- [ ] **Step 2: Tipos** — en `src/lib/supabase/types.ts`:
  - `Category`: agregar `margin_pct: number | null;`
  - `Article`: agregar `margin_pct: number | null;`
  - `ExchangeRate`: agregar `blue_buy: number | null;` y `blue_sell: number | null;`
  - En el objeto fallback de `getLastKnownRateOrFallback` (`src/lib/fx/get-rate.ts`) agregar `blue_buy: null, blue_sell: null,`.
  - Al final de `types.ts`:

```ts
export type PricingRunSummary = {
  ok: boolean;
  error: string | null;
  blue_sell: number | null;
  dollar_used: number | null;
  recalculated: number;
  changed: number;
  published: number;
  publish_errors: number;
};

export type PricingSettings = {
  id: true;
  blue_offset: number;
  rounding: number;
  last_run_at: string | null;
  last_run_summary: PricingRunSummary | null;
};
```

- [ ] **Step 3:** `npx tsc --noEmit` → sin errores.
- [ ] **Step 4: Commit** `git add supabase/migrations/0013_precios_automaticos.sql src/lib/supabase/types.ts src/lib/fx/get-rate.ts && git commit -m "feat: esquema de precios automáticos"`

### Task 2: Fórmula pura (TDD)

**Files:** Create `src/lib/pricing/auto-price.ts`, `src/lib/pricing/auto-price.test.ts`

- [ ] **Step 1: Tests**

```ts
import { describe, expect, it } from "vitest";
import { computeAutoPrice, effectiveMargin, isRunDue, pricingDollar, roundUp } from "./auto-price";

describe("roundUp", () => {
  it("redondea hacia arriba al múltiplo", () => {
    expect(roundUp(33001, 1000)).toBe(34000);
    expect(roundUp(34000, 1000)).toBe(34000);
  });
});

describe("pricingDollar", () => {
  it("suma el ajuste al blue", () => {
    expect(pricingDollar(1710, 20)).toBe(1730);
  });
});

describe("effectiveMargin", () => {
  it("el del artículo gana sobre el de la categoría", () => {
    expect(effectiveMargin(30, 60)).toBe(30);
  });
  it("usa el de la categoría si el artículo no tiene", () => {
    expect(effectiveMargin(null, 60)).toBe(60);
  });
  it("null si ninguno tiene (precio manual)", () => {
    expect(effectiveMargin(null, null)).toBeNull();
  });
  it("0 es un margen válido", () => {
    expect(effectiveMargin(0, 60)).toBe(0);
  });
});

describe("computeAutoPrice", () => {
  const base = { marginPct: 60, dollar: 1730, rounding: 1000 };
  it("costo en USD: convierte, aplica margen y redondea", () => {
    // 20 × 1730 = 34600 × 1.6 = 55360 → 56000
    expect(computeAutoPrice({ ...base, costAmount: 20, costCurrency: "USD" })).toBe(56000);
  });
  it("costo en ARS: no convierte", () => {
    // 2707 × 1.6 = 4331.2 → 5000
    expect(computeAutoPrice({ ...base, costAmount: 2707, costCurrency: "ARS" })).toBe(5000);
  });
  it("null sin costo", () => {
    expect(computeAutoPrice({ ...base, costAmount: null, costCurrency: null })).toBeNull();
  });
});

describe("isRunDue", () => {
  it("corre si nunca corrió", () => {
    expect(isRunDue(null, "2026-12-03")).toBe(true);
  });
  it("no corre si ya corrió hoy (hora Argentina)", () => {
    // 2026-12-03 12:00 UTC = 09:00 en Argentina
    expect(isRunDue("2026-12-03T12:00:00Z", "2026-12-03")).toBe(false);
  });
  it("corre si la última fue ayer en Argentina aunque en UTC sea hoy", () => {
    // 2026-12-03 02:00 UTC = 2026-12-02 23:00 en Argentina
    expect(isRunDue("2026-12-03T02:00:00Z", "2026-12-03")).toBe(true);
  });
});
```

- [ ] **Step 2:** `npx vitest run src/lib/pricing` → FAIL (módulo no existe).

- [ ] **Step 3: Implementación**

```ts
import type { Currency } from "@/lib/supabase/types";

export function roundUp(value: number, step: number): number {
  return Math.ceil(value / step) * step;
}

/** Dólar para precios: blue venta del día + ajuste fijo. */
export function pricingDollar(blueSell: number, offset: number): number {
  return blueSell + offset;
}

/** Margen propio del artículo o, si no tiene, el de su categoría. null = precio manual. */
export function effectiveMargin(articleMargin: number | null, categoryMargin: number | null): number | null {
  return articleMargin ?? categoryMargin ?? null;
}

export function computeAutoPrice(input: {
  costAmount: number | null;
  costCurrency: Currency | null;
  marginPct: number;
  dollar: number;
  rounding: number;
}): number | null {
  if (input.costAmount === null || input.costCurrency === null) return null;
  const costArs = input.costCurrency === "USD" ? input.costAmount * input.dollar : input.costAmount;
  return roundUp(costArs * (1 + input.marginPct / 100), input.rounding);
}

const argentinaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" });

/** ¿Toca el recálculo diario? Compara fechas en hora de Argentina. */
export function isRunDue(lastRunAt: string | null, todayArgentina: string): boolean {
  if (!lastRunAt) return true;
  return argentinaDate.format(new Date(lastRunAt)) !== todayArgentina;
}
```

- [ ] **Step 4:** `npx vitest run src/lib/pricing` → todos pasan.
- [ ] **Step 5: Commit** `git add src/lib/pricing && git commit -m "feat: fórmula de precio automático"`

### Task 3: Dólar blue del día

**Files:** Modify `src/lib/fx/get-rate.ts`

- [ ] **Step 1:** Agregar al final:

```ts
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
```

- [ ] **Step 2:** `npx tsc --noEmit` → OK.
- [ ] **Step 3: Commit** `git add src/lib/fx/get-rate.ts && git commit -m "feat: cotización del dólar blue del día"`

### Task 4: Servicio de precios

**Files:** Create `src/lib/services/pricing.ts`

- [ ] **Step 1:**

```ts
import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getTodayBlueSell } from "@/lib/fx/get-rate";
import { computeAutoPrice, effectiveMargin, pricingDollar } from "@/lib/pricing/auto-price";
import { publishArticle } from "@/lib/woocommerce/sync";
import type { Currency, PricingRunSummary, PricingSettings } from "@/lib/supabase/types";

export async function getPricingSettings(): Promise<PricingSettings> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("pricing_settings").select("*").eq("id", true).single();
  if (error) throw error;
  return data as PricingSettings;
}

export async function updatePricingSettings(input: { blue_offset: number; rounding: number }) {
  const supabase = await createClient();
  const { error } = await supabase.from("pricing_settings").update(input).eq("id", true);
  if (error) throw error;
}

export async function updateCategoryMargin(categoryId: string, marginPct: number | null) {
  const supabase = await createClient();
  const { error } = await supabase.from("categories").update({ margin_pct: marginPct }).eq("id", categoryId);
  if (error) throw error;
}

type PricingRow = {
  id: string;
  sell_online: boolean;
  sale_price: number | null;
  sale_price_currency: Currency | null;
  last_cost_amount: number | null;
  last_cost_currency: Currency | null;
  margin_pct: number | null;
  category: { margin_pct: number | null } | null;
};

/** Artículos activos con margen pero sin costo: no se les puede calcular precio. */
export async function listArticlesWithoutCost(): Promise<{ id: string; name: string }[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("articles")
    .select("id, name, margin_pct, last_cost_amount, category:categories(margin_pct)")
    .eq("is_active", true)
    .is("last_cost_amount", null);
  if (error) throw error;
  return (data as unknown as (PricingRow & { name: string })[])
    .filter((a) => effectiveMargin(a.margin_pct, a.category?.margin_pct ?? null) !== null)
    .map((a) => ({ id: a.id, name: a.name }));
}

/**
 * Recalcula el precio de los artículos con margen, guarda los que cambiaron y
 * sube a WooCommerce los que se venden online. Sin blue real del día no hace nada.
 */
export async function recalculateAutoPrices(): Promise<PricingRunSummary> {
  const supabase = await createClient();
  const settings = await getPricingSettings();
  const summary: PricingRunSummary = {
    ok: false, error: null, blue_sell: null, dollar_used: null,
    recalculated: 0, changed: 0, published: 0, publish_errors: 0,
  };

  const blueSell = await getTodayBlueSell();
  if (blueSell === null) {
    summary.error = "No se pudo obtener el dólar blue de hoy: no se cambiaron precios.";
  } else {
    summary.blue_sell = blueSell;
    const dollar = pricingDollar(blueSell, Number(settings.blue_offset));
    summary.dollar_used = dollar;

    const { data, error } = await supabase
      .from("articles")
      .select("id, sell_online, sale_price, sale_price_currency, last_cost_amount, last_cost_currency, margin_pct, category:categories(margin_pct)")
      .eq("is_active", true);
    if (error) throw error;

    for (const a of data as unknown as PricingRow[]) {
      const margin = effectiveMargin(a.margin_pct, a.category?.margin_pct ?? null);
      if (margin === null) continue;
      const price = computeAutoPrice({
        costAmount: a.last_cost_amount === null ? null : Number(a.last_cost_amount),
        costCurrency: a.last_cost_currency,
        marginPct: Number(margin),
        dollar,
        rounding: Number(settings.rounding),
      });
      if (price === null) continue;
      summary.recalculated++;

      const unchanged = a.sale_price !== null && Number(a.sale_price) === price && a.sale_price_currency === "ARS";
      if (unchanged) continue;

      const { error: updateError } = await supabase
        .from("articles")
        .update({ sale_price: price, sale_price_currency: "ARS" })
        .eq("id", a.id);
      if (updateError) throw updateError;
      summary.changed++;

      if (a.sell_online) {
        try {
          await publishArticle(a.id);
          summary.published++;
        } catch (err) {
          // publishArticle ya deja wc_sync_status = 'error' con el detalle.
          console.error(`[precios] no se pudo subir ${a.id} a la web:`, err);
          summary.publish_errors++;
        }
      }
    }
    summary.ok = true;
  }

  const { error: saveError } = await supabase
    .from("pricing_settings")
    .update({ last_run_at: new Date().toISOString(), last_run_summary: summary })
    .eq("id", true);
  if (saveError) throw saveError;
  return summary;
}

/** Crea las categorías nuevas (por nombre) y asigna cada artículo a la suya. */
export async function applyCategoryAssignments(assignments: { articleId: string; category: string }[]) {
  const supabase = await createClient();
  const { data: existing, error } = await supabase.from("categories").select("id, name");
  if (error) throw error;
  const byName = new Map((existing ?? []).map((c) => [c.name.toLowerCase(), c.id as string]));

  for (const { articleId, category } of assignments) {
    const name = category.trim();
    if (!name) continue;
    let id = byName.get(name.toLowerCase());
    if (!id) {
      const slug = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
      const { data: created, error: createError } = await supabase
        .from("categories")
        .insert({ name, slug })
        .select("id")
        .single();
      if (createError) throw createError;
      id = created.id as string;
      byName.set(name.toLowerCase(), id);
    }
    const { error: assignError } = await supabase.from("articles").update({ category_id: id }).eq("id", articleId);
    if (assignError) throw assignError;
  }
}
```

- [ ] **Step 2:** `npx tsc --noEmit` → OK. Verificar que `publishArticle` deja el artículo en `wc_sync_status='error'` cuando falla (leer `src/lib/woocommerce/sync.ts`); si relanza, el `try/catch` de arriba ya lo contempla.
- [ ] **Step 3: Commit** `git add src/lib/services/pricing.ts && git commit -m "feat: servicio de recálculo de precios automáticos"`

### Task 5: Sugerencia de categorías con Gemini

**Files:** Create `src/lib/ai/gemini/suggest-categories.ts`

- [ ] **Step 1:**

```ts
import "server-only";
import { Type } from "@google/genai";
import { getGeminiClient } from "./client";

const MODEL = "gemini-2.5-flash";

const RESPONSE_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: { index: { type: Type.INTEGER }, category: { type: Type.STRING } },
    required: ["index", "category"],
  },
};

const PROMPT = `Sos el encargado del catálogo de una tienda de accesorios y reparación de
celulares y computadoras en Argentina. Te paso categorías existentes y una lista numerada de
artículos. Asigná a cada artículo UNA categoría corta en español y en plural (ej. "Fundas",
"Cargadores", "Cables", "Baterías", "Vidrios templados", "iPhone", "iPad", "MacBook").
Usá una categoría existente si encaja; si no, proponé una nueva. Devolvé un array JSON con
{ index, category } por artículo, con index igual al número de la lista.`;

/** Una sola llamada para todos los artículos. Devuelve la categoría sugerida por índice. */
export async function suggestCategories(names: string[], existing: string[]): Promise<string[]> {
  if (names.length === 0) return [];
  const client = getGeminiClient();
  const list = names.map((n, i) => `${i}: ${n}`).join("\n");
  const response = await client.models.generateContent({
    model: MODEL,
    contents: [{ role: "user", parts: [{ text: `${PROMPT}\n\nCategorías existentes: ${existing.join(", ") || "(ninguna)"}\n\nArtículos:\n${list}` }] }],
    config: { responseMimeType: "application/json", responseSchema: RESPONSE_SCHEMA },
  });
  const parsed = JSON.parse(response.text ?? "[]") as { index: number; category: string }[];
  const result = names.map(() => "");
  for (const p of parsed) if (p.index >= 0 && p.index < names.length) result[p.index] = p.category.trim();
  return result;
}
```

- [ ] **Step 2:** `npx tsc --noEmit` → OK.
- [ ] **Step 3: Commit** `git add src/lib/ai/gemini/suggest-categories.ts && git commit -m "feat: sugerir categorías con Gemini"`

### Task 6: Server actions y disparo al confirmar factura

**Files:** Create `src/app/(app)/precios/pricing-actions.ts`; Modify `src/app/(app)/facturas/actions.ts`

- [ ] **Step 1: `pricing-actions.ts`**

```ts
"use server";

import { revalidatePath } from "next/cache";
import {
  applyCategoryAssignments,
  getPricingSettings,
  recalculateAutoPrices,
  updateCategoryMargin,
  updatePricingSettings,
} from "@/lib/services/pricing";
import { listArticles, listCategories } from "@/lib/services/stock";
import { suggestCategories } from "@/lib/ai/gemini/suggest-categories";
import { isRunDue } from "@/lib/pricing/auto-price";
import { todayInArgentina } from "@/lib/dates";
import type { PricingRunSummary } from "@/lib/supabase/types";

function revalidateAll() {
  revalidatePath("/precios");
  revalidatePath("/stock", "layout");
}

export async function recalculatePricesAction(): Promise<PricingRunSummary> {
  const summary = await recalculateAutoPrices();
  revalidateAll();
  return summary;
}

/** Para el runner del layout: solo corre si hoy todavía no corrió. */
export async function runDailyPricesAction(): Promise<PricingRunSummary | null> {
  const settings = await getPricingSettings();
  if (!isRunDue(settings.last_run_at, todayInArgentina())) return null;
  return recalculatePricesAction();
}

function parseMargin(value: FormDataEntryValue | null): number | null {
  const text = String(value ?? "").trim().replace(",", ".");
  if (text === "") return null;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) throw new Error("El margen tiene que ser un número mayor o igual a 0");
  return n;
}

export async function saveMarginsAction(formData: FormData): Promise<PricingRunSummary> {
  const offset = Number(formData.get("blue_offset"));
  const rounding = Number(formData.get("rounding"));
  if (!Number.isFinite(offset) || offset < 0) throw new Error("Ajuste del dólar inválido");
  if (!Number.isFinite(rounding) || rounding <= 0) throw new Error("Redondeo inválido");
  await updatePricingSettings({ blue_offset: offset, rounding });

  for (const [key, value] of formData.entries()) {
    if (key.startsWith("margin:")) await updateCategoryMargin(key.slice(7), parseMargin(value));
  }
  return recalculatePricesAction();
}

export async function suggestCategoriesAction(): Promise<{ articleId: string; name: string; category: string }[]> {
  const [articles, categories] = await Promise.all([listArticles(), listCategories()]);
  const pending = articles.filter((a) => a.category_id === null);
  const suggested = await suggestCategories(pending.map((a) => a.name), categories.map((c) => c.name));
  return pending.map((a, i) => ({ articleId: a.id, name: a.name, category: suggested[i] }));
}

export async function applyCategoriesAction(assignments: { articleId: string; category: string }[]) {
  await applyCategoryAssignments(assignments);
  revalidateAll();
}
```

Verificar antes que `listArticles()` sin parámetros devuelve los artículos activos con `category_id` (leer `src/lib/services/stock.ts:18`).

- [ ] **Step 2: Facturas** — en `confirmInvoiceAction` (`src/app/(app)/facturas/actions.ts`), después de `await confirmInvoice(invoiceId);`:

```ts
  await recalculateAutoPrices().catch((err) => {
    // La factura ya quedó confirmada; el recálculo se reintenta mañana o a mano.
    console.error("[facturas] falló el recálculo de precios:", err);
  });
  revalidatePath("/precios");
```

e importar `import { recalculateAutoPrices } from "@/lib/services/pricing";`.

- [ ] **Step 3:** `npx tsc --noEmit` → OK.
- [ ] **Step 4: Commit** `git add "src/app/(app)/precios/pricing-actions.ts" "src/app/(app)/facturas/actions.ts" && git commit -m "feat: acciones de márgenes y recálculo al confirmar factura"`

### Task 7: Runner diario en el layout

**Files:** Create `src/components/layout/auto-price-runner.tsx`; Modify `src/app/(app)/layout.tsx`

- [ ] **Step 1:**

```tsx
"use client";

import { useEffect, useRef } from "react";
import { useSyncStatus } from "./sync-status-context";
import { runDailyPricesAction } from "@/app/(app)/precios/pricing-actions";

/** Al abrir la app, recalcula los precios automáticos si hoy todavía no se hizo. */
export function AutoPriceRunner() {
  const { setSyncing, setIdle, setError } = useSyncStatus();
  const started = useRef(false);

  useEffect(() => {
    // El ref evita una segunda corrida (StrictMode monta dos veces en desarrollo).
    if (started.current) return;
    started.current = true;
    setSyncing();
    runDailyPricesAction()
      .then((summary) => {
        if (summary && (!summary.ok || summary.publish_errors > 0)) setError();
        else setIdle();
      })
      .catch((err) => {
        console.error("[precios] falló el recálculo diario:", err);
        setError();
      });
  }, [setSyncing, setIdle, setError]);

  return null;
}
```

- [ ] **Step 2:** En `src/app/(app)/layout.tsx` importar `AutoPriceRunner` desde `@/components/layout/auto-price-runner` y renderizar `<AutoPriceRunner />` como primer hijo de `<SyncStatusProvider>`.
- [ ] **Step 3:** `npx tsc --noEmit` → OK.
- [ ] **Step 4: Commit** `git add src/components/layout/auto-price-runner.tsx "src/app/(app)/layout.tsx" && git commit -m "feat: recálculo diario de precios al abrir la app"`

### Task 8: Pestaña "Márgenes" en Precios

**Files:** Create `src/components/prices/margins-panel.tsx`, `src/components/prices/category-suggestions.tsx`; Modify `src/app/(app)/precios/page.tsx`

- [ ] **Step 1: `margins-panel.tsx`**

```tsx
"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { recalculatePricesAction, saveMarginsAction } from "@/app/(app)/precios/pricing-actions";
import type { PricingRunSummary, PricingSettings } from "@/lib/supabase/types";

export type MarginCategory = { id: string; name: string; margin_pct: number | null; articles: number };

const dateTime = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires",
});
const ars = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

function summaryText(s: PricingRunSummary): string {
  if (!s.ok) return s.error ?? "No se pudieron recalcular los precios.";
  return `Blue ${ars.format(s.blue_sell ?? 0)} → dólar usado ${ars.format(s.dollar_used ?? 0)} · ` +
    `${s.recalculated} con precio automático · ${s.changed} cambiaron · ${s.published} subidos a la web` +
    (s.publish_errors > 0 ? ` · ${s.publish_errors} con error al subir` : "");
}

export function MarginsPanel({
  settings, categories,
}: { settings: PricingSettings; categories: MarginCategory[] }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const last = settings.last_run_summary;

  function run(action: () => Promise<PricingRunSummary>) {
    setMessage(null);
    startTransition(async () => {
      try {
        setMessage(summaryText(await action()));
      } catch (err) {
        console.error("[precios] error en márgenes:", err);
        setMessage(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="text-sm text-muted-foreground">
        {settings.last_run_at && last
          ? `Última actualización: ${dateTime.format(new Date(settings.last_run_at))} · ${summaryText(last)}`
          : "Todavía no se recalcularon precios."}
      </div>
      <form
        className="space-y-4"
        action={(formData) => run(() => saveMarginsAction(formData))}
      >
        <div className="flex flex-wrap gap-4">
          <div className="space-y-1">
            <Label htmlFor="blue_offset">Ajuste sobre el blue ($)</Label>
            <Input id="blue_offset" name="blue_offset" type="number" min={0} step="1" defaultValue={settings.blue_offset} className="w-32" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rounding">Redondeo hacia arriba ($)</Label>
            <Input id="rounding" name="rounding" type="number" min={1} step="1" defaultValue={settings.rounding} className="w-32" />
          </div>
        </div>
        <div className="divide-y rounded-lg ring-1 ring-border">
          {categories.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-4 px-3 py-2">
              <div>
                <div className="font-medium">{c.name}</div>
                <div className="text-xs text-muted-foreground">{c.articles} artículos</div>
              </div>
              <div className="flex items-center gap-2">
                <Input name={`margin:${c.id}`} type="number" min={0} step="0.1" placeholder="Manual" defaultValue={c.margin_pct ?? ""} className="w-28" />
                <span className="text-sm text-muted-foreground">%</span>
              </div>
            </div>
          ))}
          {categories.length === 0 && <p className="px-3 py-4 text-sm text-muted-foreground">No hay categorías todavía.</p>}
        </div>
        <p className="text-xs text-muted-foreground">Vacío = precio manual (por ejemplo iPhone, iPad, MacBook).</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar y recalcular"}</Button>
          <Button type="button" variant="outline" disabled={pending} onClick={() => run(recalculatePricesAction)}>
            Recalcular ahora
          </Button>
        </div>
      </form>
      {message && <p className="text-sm">{message}</p>}
    </div>
  );
}
```

- [ ] **Step 2: `category-suggestions.tsx`**

```tsx
"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { applyCategoriesAction, suggestCategoriesAction } from "@/app/(app)/precios/pricing-actions";

type Suggestion = { articleId: string; name: string; category: string };

export function CategorySuggestions({ uncategorized }: { uncategorized: number }) {
  const [pending, startTransition] = useTransition();
  const [rows, setRows] = useState<Suggestion[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  function suggest() {
    setError(null);
    startTransition(async () => {
      try {
        setRows(await suggestCategoriesAction());
      } catch (err) {
        console.error("[precios] no se pudieron sugerir categorías:", err);
        setError("No se pudieron sugerir categorías. Probá de nuevo.");
      }
    });
  }

  function apply() {
    if (!rows) return;
    setError(null);
    startTransition(async () => {
      try {
        await applyCategoriesAction(rows.filter((r) => r.category.trim() !== ""));
        setRows(null);
      } catch (err) {
        console.error("[precios] no se pudieron asignar categorías:", err);
        setError("No se pudieron guardar las categorías. Probá de nuevo.");
      }
    });
  }

  if (!rows) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-muted-foreground">{uncategorized} artículos sin categoría.</span>
        {uncategorized > 0 && (
          <Button variant="outline" size="sm" onClick={suggest} disabled={pending}>
            {pending ? "Pensando…" : "Sugerir categorías con IA"}
          </Button>
        )}
        {error && <span className="text-destructive">{error}</span>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Revisá y corregí antes de guardar. Vacío = no asignar.</p>
      <div className="max-h-96 divide-y overflow-y-auto rounded-lg ring-1 ring-border">
        {rows.map((r, i) => (
          <div key={r.articleId} className="flex items-center justify-between gap-4 px-3 py-1.5">
            <span className="text-sm">{r.name}</span>
            <Input
              value={r.category}
              onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))}
              className="h-8 w-48"
            />
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <Button onClick={apply} disabled={pending}>{pending ? "Guardando…" : "Confirmar categorías"}</Button>
        <Button variant="outline" onClick={() => setRows(null)} disabled={pending}>Cancelar</Button>
        {error && <span className="text-sm text-destructive">{error}</span>}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Página** — en `src/app/(app)/precios/page.tsx`:
  - Imports: `Tabs, TabsContent, TabsList, TabsTrigger` de `@/components/ui/tabs`; `listCategories` de `@/lib/services/stock`; `getPricingSettings, listArticlesWithoutCost` de `@/lib/services/pricing`; `MarginsPanel` y `CategorySuggestions`.
  - Ampliar el `Promise.all`: `const [sources, articles, categories, settings, withoutCost] = await Promise.all([listTrackedSources(), listArticles(), listCategories(), getPricingSettings(), listArticlesWithoutCost()]);`
  - Calcular:

```tsx
  const marginCategories = categories.map((c) => ({
    id: c.id, name: c.name, margin_pct: c.margin_pct,
    articles: articles.filter((a) => a.category_id === c.id).length,
  }));
  const uncategorized = articles.filter((a) => a.category_id === null).length;
```

  - Envolver TODO lo que hoy está debajo de `<PageHeader … />` en `<TabsContent value="proveedores">…</TabsContent>`, y agregar:

```tsx
      <Tabs defaultValue="proveedores" className="space-y-4">
        <TabsList>
          <TabsTrigger value="proveedores">Proveedores</TabsTrigger>
          <TabsTrigger value="margenes">Márgenes</TabsTrigger>
        </TabsList>
        <TabsContent value="proveedores" className="space-y-6">
          {/* contenido actual de la página */}
        </TabsContent>
        <TabsContent value="margenes" className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Márgenes de ganancia</CardTitle></CardHeader>
            <CardContent><MarginsPanel settings={settings} categories={marginCategories} /></CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Categorías</CardTitle></CardHeader>
            <CardContent><CategorySuggestions uncategorized={uncategorized} /></CardContent>
          </Card>
          {withoutCost.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Con margen pero sin costo ({withoutCost.length})</CardTitle></CardHeader>
              <CardContent className="space-y-1 text-sm">
                {withoutCost.map((a) => (
                  <Link key={a.id} href={`/stock/${a.id}`} className="block hover:text-primary">{a.name}</Link>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
```

  (importar `Link from "next/link"` si la página no lo importa).

- [ ] **Step 4:** `npx tsc --noEmit` y `npx eslint "src/app/(app)/precios" src/components/prices` → OK.
- [ ] **Step 5: Commit** `git add "src/app/(app)/precios/page.tsx" src/components/prices && git commit -m "feat: pestaña de márgenes en Precios"`

### Task 9: Margen en la ficha del artículo

**Files:** Modify `src/app/(app)/stock/[id]/page.tsx`, `src/components/stock/online-sale-section.tsx`, `src/app/(app)/stock/actions.ts`, `src/lib/services/online-sale.ts`

- [ ] **Step 1: Servicio** — `OnlineSaleInput` agrega `margin_pct: number | null;` (se guarda con el mismo `update`).

- [ ] **Step 2: Acción** — en `saveOnlineSaleAction` (`src/app/(app)/stock/actions.ts`): leer el margen y, si el artículo queda con margen efectivo, no pisar el precio con el del formulario y recalcular:

```ts
  const marginText = String(formData.get("margin_pct") ?? "").trim().replace(",", ".");
  const margin_pct = marginText === "" ? null : Number(marginText);
  if (margin_pct !== null && (!Number.isFinite(margin_pct) || margin_pct < 0)) {
    throw new Error("El margen tiene que ser un número mayor o igual a 0");
  }
  const autoPriced = formData.get("auto_priced") === "1" || margin_pct !== null;
```

  En `updateOnlineSaleSettings(...)` pasar `margin_pct` y, si `autoPriced`, omitir `sale_price`/`sale_price_currency` del objeto (no tocarlos). Después de subir la imagen: si `autoPriced`, `await recalculateAutoPrices()` (que publica si cambió) y además `if (sell_online) await publishArticle(articleId);` para que se suban descripción/imagen/categoría. Importar `recalculateAutoPrices` de `@/lib/services/pricing`. Para omitir los campos, cambiar el tipo del parámetro de `updateOnlineSaleSettings` a `Partial<OnlineSaleInput>`.

- [ ] **Step 3: Página** — en `src/app/(app)/stock/[id]/page.tsx` calcular y pasar a `OnlineSaleSection`:

```tsx
  const autoMargin = effectiveMargin(article.margin_pct, article.category?.margin_pct ?? null);
```

  (`import { effectiveMargin } from "@/lib/pricing/auto-price";`) → `<OnlineSaleSection article={article} categories={wcCategories} autoMargin={autoMargin} />`.

- [ ] **Step 4: Sección** — en `online-sale-section.tsx`:
  - Prop nueva `autoMargin: number | null`.
  - Antes del bloque de precio, agregar:

```tsx
          <div className="space-y-1">
            <Label htmlFor="margin_pct">Margen propio (%)</Label>
            <Input id="margin_pct" name="margin_pct" type="number" min={0} step="0.1"
              placeholder="El de la categoría" defaultValue={article.margin_pct ?? ""} className="w-40" />
          </div>
          {autoMargin !== null && <input type="hidden" name="auto_priced" value="1" />}
```

  - Si `autoMargin !== null`, reemplazar los inputs de precio y moneda por:

```tsx
          <p className="text-sm">
            <span className="font-medium">Precio automático:</span>{" "}
            {article.sale_price !== null ? `ARS ${Number(article.sale_price).toLocaleString("es-AR")}` : "sin calcular (falta costo)"}
            <span className="text-muted-foreground"> · margen {autoMargin}% sobre el último costo</span>
          </p>
```

    y dejar los inputs actuales cuando `autoMargin === null`.

- [ ] **Step 5:** `npx tsc --noEmit`, `npm test` → OK.
- [ ] **Step 6: Commit** `git add -A src && git commit -m "feat: margen propio y precio automático en la ficha"`

### Task 10: Verificación

- [ ] **Step 1:** `npm test`, `npx tsc --noEmit`, `npx eslint src` → sin errores nuevos.
- [ ] **Step 2 (usuario):** correr `0013_precios_automaticos.sql` en el SQL Editor.
- [ ] **Step 3 (usuario):** reiniciar el dev server limpio (matar el proceso de :3000, `rm -rf .next/dev`, `npm run dev`). Prueba: Precios → Márgenes → sugerir y confirmar categorías → poner margen a una categoría con artículos con costo → Guardar y recalcular → ver el resumen, el precio en la ficha y en la web (un artículo con "Vender en la web").
- [ ] **Step 4:** Con el OK: merge a `master`, push, borrar rama.
