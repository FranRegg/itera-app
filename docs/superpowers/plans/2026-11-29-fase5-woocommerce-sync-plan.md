# Fase 5 — Sync de precio/catálogo con WooCommerce — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dejar que, desde la ficha de un artículo, el dueño marque "Vender en la web", le cargue precio/descripción/foto/categoría, y la webapp lo publique o actualice en WooCommerce automáticamente (sin tocar stock ni pedidos).

**Architecture:** Server Action en `/stock/[id]` llama a un orquestador (`publishArticle`) que: linkea por SKU o crea el producto en WooCommerce vía `@woocommerce/woocommerce-rest-api`, sube la foto a un bucket público de Supabase Storage para que WooCommerce la copie por URL, y guarda el resultado (id vinculado + estado) en `articles`. La lógica pura de armar el payload y decidir crear-vs-actualizar vive en archivos separados y testeados con Vitest; el resto (llamadas a Supabase/WooCommerce) sigue el mismo patrón sin tests que ya usa `src/lib/services/stock.ts` en Fase 1.

**Tech Stack:** Next.js Server Actions, `@woocommerce/woocommerce-rest-api`, Supabase (Postgres + Storage), Vitest (nuevo, no existía test runner en el proyecto).

**Spec:** `docs/superpowers/specs/2026-11-29-fase5-woocommerce-sync-design.md`

---

### Task 1: Setup de Vitest

El proyecto no tiene ningún test runner. Lo agregamos para poder testear la lógica pura de esta fase (más adelante se puede reusar para otras).

**Files:**
- Create: `vitest.config.ts`
- Modify: `package.json`

- [ ] **Step 1: Instalar Vitest**

Run: `npm install -D vitest`

- [ ] **Step 2: Crear la config**

```ts
// vitest.config.ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
```

- [ ] **Step 3: Agregar el script `test` a `package.json`**

En la sección `"scripts"`, agregar:

```json
"test": "vitest run"
```

- [ ] **Step 4: Verificar que corre (sin tests todavía)**

Run: `npm run test`
Expected: `No test files found` (sale sin error de configuración) — es esperable, todavía no escribimos ningún test.

- [ ] **Step 5: Commit**

```bash
git add vitest.config.ts package.json package-lock.json
git commit -m "chore: agregar Vitest como test runner"
```

---

### Task 2: Migración de esquema — columnas de venta online + bucket de fotos

**Files:**
- Create: `supabase/migrations/0002_fase5_woocommerce.sql`

- [ ] **Step 1: Escribir la migración**

```sql
-- supabase/migrations/0002_fase5_woocommerce.sql
-- Fase 5 — columnas para venta online (sync con WooCommerce) + bucket de fotos.

alter table public.articles
  add column sell_online boolean not null default false,
  add column sale_price numeric,
  add column sale_price_currency text check (sale_price_currency in ('ARS', 'USD')),
  add column description text,
  add column image_path text,
  add column wc_category_id integer,
  add column woocommerce_product_id integer,
  add column wc_sync_status text not null default 'pending'
    check (wc_sync_status in ('pending', 'synced', 'error')),
  add column wc_sync_error text,
  add column wc_last_synced_at timestamptz;

-- Bucket público: WooCommerce necesita descargar la foto por URL pública
-- para copiarla a su media library (a diferencia de `invoices`, privado).
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

create policy "authenticated_upload_product_images"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'product-images');

create policy "authenticated_update_product_images"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'product-images');

create policy "public_read_product_images"
  on storage.objects for select
  to public
  using (bucket_id = 'product-images');
```

- [ ] **Step 2: Aplicarla en Supabase**

Abrir el SQL Editor del proyecto en el dashboard de Supabase
(`https://supabase.com/dashboard/project/<project-ref>/sql/new`), pegar el
contenido completo del archivo de arriba, y correrlo (botón **Run**).
Verificar que el resultado sea `Success. No rows returned` y que, en
*Table Editor → articles*, aparezcan las columnas nuevas, y en
*Storage*, el bucket `product-images`.

(Alternativa si el proyecto está linkeado con la CLI: `npx supabase db push`.)

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/0002_fase5_woocommerce.sql
git commit -m "feat: columnas de venta online + bucket product-images"
```

---

### Task 3: Tipos TypeScript

**Files:**
- Modify: `src/lib/supabase/types.ts`

- [ ] **Step 1: Extender `Article` y agregar los tipos nuevos**

Agregar al final de `src/lib/supabase/types.ts` (después del tipo
`LowStockRow` existente):

```ts
export type WcSyncStatus = "pending" | "synced" | "error";

export type WcCategory = {
  id: number;
  name: string;
};
```

Y reemplazar la definición actual de `Article`:

```ts
export type Article = {
  id: string;
  sku: string | null;
  name: string;
  category_id: string | null;
  unit: string;
  stock_actual: number;
  stock_minimo: number;
  last_cost_amount: number | null;
  last_cost_currency: Currency | null;
  last_cost_usd: number | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  sell_online: boolean;
  sale_price: number | null;
  sale_price_currency: Currency | null;
  description: string | null;
  image_path: string | null;
  wc_category_id: number | null;
  woocommerce_product_id: number | null;
  wc_sync_status: WcSyncStatus;
  wc_sync_error: string | null;
  wc_last_synced_at: string | null;
};
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: sin errores (nada todavía usa los campos nuevos, así que no
debería romper nada existente).

- [ ] **Step 3: Commit**

```bash
git add src/lib/supabase/types.ts
git commit -m "feat: tipos de Article para venta online y WcCategory"
```

---

### Task 4: `buildProductPayload` (TDD, función pura)

Arma el payload que se manda a la API de WooCommerce a partir de los datos
del artículo. Función pura: sin red, sin Supabase — fácil de testear.

**Files:**
- Create: `src/lib/woocommerce/payload.ts`
- Test: `src/lib/woocommerce/payload.test.ts`

- [ ] **Step 1: Escribir los tests (deben fallar)**

```ts
// src/lib/woocommerce/payload.test.ts
import { describe, expect, it } from "vitest";
import { buildProductPayload } from "./payload";

describe("buildProductPayload", () => {
  it("arma el payload mínimo con solo nombre y precio", () => {
    const payload = buildProductPayload({
      name: "iPhone 12 128GB",
      sku: null,
      sale_price: 450000,
      description: null,
      wc_category_id: null,
      image_url: null,
    });

    expect(payload).toEqual({
      name: "iPhone 12 128GB",
      regular_price: "450000",
    });
  });

  it("incluye sku, descripción, categoría e imagen cuando están presentes", () => {
    const payload = buildProductPayload({
      name: "iPhone 12 128GB",
      sku: "IPH12-128",
      sale_price: 450000,
      description: "Usado premium, batería 92%",
      wc_category_id: 14,
      image_url: "https://example.supabase.co/storage/v1/object/public/product-images/foo.jpg",
    });

    expect(payload).toEqual({
      name: "iPhone 12 128GB",
      regular_price: "450000",
      sku: "IPH12-128",
      description: "Usado premium, batería 92%",
      categories: [{ id: 14 }],
      images: [{ src: "https://example.supabase.co/storage/v1/object/public/product-images/foo.jpg" }],
    });
  });

  it("redondea el precio a entero (la tienda no muestra decimales)", () => {
    const payload = buildProductPayload({
      name: "Cable USB-C",
      sku: null,
      sale_price: 9999.6,
      description: null,
      wc_category_id: null,
      image_url: null,
    });

    expect(payload.regular_price).toBe("10000");
  });
});
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `npm run test -- payload`
Expected: FAIL — `Cannot find module './payload'` (todavía no existe).

- [ ] **Step 3: Implementar**

```ts
// src/lib/woocommerce/payload.ts
export type ArticleForSync = {
  name: string;
  sku: string | null;
  sale_price: number;
  description: string | null;
  wc_category_id: number | null;
  image_url: string | null;
};

export type WcProductPayload = {
  name: string;
  sku?: string;
  regular_price: string;
  description?: string;
  categories?: { id: number }[];
  images?: { src: string }[];
};

export function buildProductPayload(article: ArticleForSync): WcProductPayload {
  const payload: WcProductPayload = {
    name: article.name,
    regular_price: String(Math.round(article.sale_price)),
  };

  if (article.sku) payload.sku = article.sku;
  if (article.description) payload.description = article.description;
  if (article.wc_category_id) payload.categories = [{ id: article.wc_category_id }];
  if (article.image_url) payload.images = [{ src: article.image_url }];

  return payload;
}
```

- [ ] **Step 4: Correr los tests y verificar que pasan**

Run: `npm run test -- payload`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/woocommerce/payload.ts src/lib/woocommerce/payload.test.ts
git commit -m "feat: buildProductPayload para WooCommerce (TDD)"
```

---

### Task 5: `determineSyncPlan` (TDD, función pura)

Decide si hay que crear un producto nuevo en WooCommerce o actualizar uno
existente (ya vinculado, o encontrado por SKU).

**Files:**
- Create: `src/lib/woocommerce/sync-plan.ts`
- Test: `src/lib/woocommerce/sync-plan.test.ts`

- [ ] **Step 1: Escribir los tests (deben fallar)**

```ts
// src/lib/woocommerce/sync-plan.test.ts
import { describe, expect, it } from "vitest";
import { determineSyncPlan } from "./sync-plan";

describe("determineSyncPlan", () => {
  it("actualiza el producto ya vinculado si el artículo tiene woocommerce_product_id", () => {
    const plan = determineSyncPlan({ woocommerce_product_id: 42, wcMatchId: null });
    expect(plan).toEqual({ action: "update", productId: 42 });
  });

  it("actualiza el producto encontrado por SKU si no hay vínculo previo", () => {
    const plan = determineSyncPlan({ woocommerce_product_id: null, wcMatchId: 99 });
    expect(plan).toEqual({ action: "update", productId: 99 });
  });

  it("prioriza el vínculo ya guardado por sobre un match por SKU", () => {
    const plan = determineSyncPlan({ woocommerce_product_id: 42, wcMatchId: 99 });
    expect(plan).toEqual({ action: "update", productId: 42 });
  });

  it("crea un producto nuevo si no hay vínculo ni match por SKU", () => {
    const plan = determineSyncPlan({ woocommerce_product_id: null, wcMatchId: null });
    expect(plan).toEqual({ action: "create" });
  });
});
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `npm run test -- sync-plan`
Expected: FAIL — `Cannot find module './sync-plan'`

- [ ] **Step 3: Implementar**

```ts
// src/lib/woocommerce/sync-plan.ts
export type SyncPlan = { action: "update"; productId: number } | { action: "create" };

export function determineSyncPlan(input: {
  woocommerce_product_id: number | null;
  wcMatchId: number | null;
}): SyncPlan {
  if (input.woocommerce_product_id) {
    return { action: "update", productId: input.woocommerce_product_id };
  }
  if (input.wcMatchId) {
    return { action: "update", productId: input.wcMatchId };
  }
  return { action: "create" };
}
```

- [ ] **Step 4: Correr los tests y verificar que pasan**

Run: `npm run test -- sync-plan`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/woocommerce/sync-plan.ts src/lib/woocommerce/sync-plan.test.ts
git commit -m "feat: determineSyncPlan para WooCommerce (TDD)"
```

---

### Task 6: Cliente de WooCommerce

Wrapper fino sobre `@woocommerce/woocommerce-rest-api` (el paquete no trae
tipos propios). Sigue el mismo patrón sin tests que el resto de los
servicios de infraestructura del proyecto (p.ej. `lib/fx/get-rate.ts`).

**Files:**
- Create: `src/lib/woocommerce/client.ts`

- [ ] **Step 1: Instalar el paquete**

Run: `npm install @woocommerce/woocommerce-rest-api`

- [ ] **Step 2: Implementar el wrapper**

```ts
// src/lib/woocommerce/client.ts
import "server-only";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const WooCommerceRestApiImport = require("@woocommerce/woocommerce-rest-api").default;

export type WcClient = {
  get: (endpoint: string, params?: Record<string, unknown>) => Promise<{ data: unknown }>;
  post: (endpoint: string, data: unknown) => Promise<{ data: unknown }>;
  put: (endpoint: string, data: unknown) => Promise<{ data: unknown }>;
};

type WooCommerceRestApiCtor = new (config: {
  url: string;
  consumerKey: string;
  consumerSecret: string;
  version: string;
}) => WcClient;

const WooCommerceRestApi = WooCommerceRestApiImport as WooCommerceRestApiCtor;

/**
 * Cliente de la API REST de WooCommerce. Requiere WC_URL,
 * WC_CONSUMER_KEY y WC_CONSUMER_SECRET en el entorno (ver .env.example).
 * Las claves se generan en WordPress: WooCommerce → Ajustes → Avanzado →
 * REST API, con permisos Lectura/Escritura.
 */
export function getWooCommerceClient(): WcClient {
  const url = process.env.WC_URL;
  const consumerKey = process.env.WC_CONSUMER_KEY;
  const consumerSecret = process.env.WC_CONSUMER_SECRET;

  if (!url || !consumerKey || !consumerSecret) {
    throw new Error(
      "Faltan WC_URL / WC_CONSUMER_KEY / WC_CONSUMER_SECRET en las variables de entorno"
    );
  }

  return new WooCommerceRestApi({ url, consumerKey, consumerSecret, version: "wc/v3" });
}
```

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 4: Commit**

```bash
git add package.json package-lock.json src/lib/woocommerce/client.ts
git commit -m "feat: cliente de WooCommerce REST API"
```

---

### Task 7: Categorías de WooCommerce

**Files:**
- Create: `src/lib/woocommerce/categories.ts`

- [ ] **Step 1: Implementar**

```ts
// src/lib/woocommerce/categories.ts
import "server-only";
import { getWooCommerceClient } from "./client";
import type { WcCategory } from "@/lib/supabase/types";

/** Trae las categorías de WooCommerce en vivo, para poblar el <select> del formulario. */
export async function listWcCategories(): Promise<WcCategory[]> {
  const client = getWooCommerceClient();
  const { data } = await client.get("products/categories", { per_page: 100 });
  const rows = data as Array<{ id: number; name: string }>;
  return rows.map((c) => ({ id: c.id, name: c.name }));
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/lib/woocommerce/categories.ts
git commit -m "feat: listado de categorías de WooCommerce"
```

---

### Task 8: Servicio de artículo para venta online

Lee/actualiza los campos nuevos de `articles`. Sigue el mismo patrón que
`src/lib/services/stock.ts`.

**Files:**
- Create: `src/lib/services/online-sale.ts`

- [ ] **Step 1: Implementar**

```ts
// src/lib/services/online-sale.ts
import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Currency } from "@/lib/supabase/types";

export type OnlineSaleInput = {
  sell_online: boolean;
  sale_price: number | null;
  sale_price_currency: Currency | null;
  description: string | null;
  wc_category_id: number | null;
};

export async function updateOnlineSaleSettings(articleId: string, input: OnlineSaleInput) {
  const supabase = await createClient();
  const { error } = await supabase.from("articles").update(input).eq("id", articleId);
  if (error) throw error;
}

export async function saveArticleImagePath(articleId: string, imagePath: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("articles")
    .update({ image_path: imagePath })
    .eq("id", articleId);
  if (error) throw error;
}

export function getPublicImageUrl(imagePath: string): string {
  // Construida a mano (no hace falta un cliente autenticado) a partir de
  // NEXT_PUBLIC_SUPABASE_URL — mismo patrón que usa el SDK internamente
  // para buckets públicos.
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return `${base}/storage/v1/object/public/product-images/${imagePath}`;
}

export async function uploadArticleImage(articleId: string, file: File): Promise<string> {
  const supabase = await createClient();
  const path = `articles/${articleId}/${Date.now()}-${file.name}`;
  const { error } = await supabase.storage.from("product-images").upload(path, file, {
    upsert: true,
  });
  if (error) throw error;
  return path;
}

export async function setSyncResult(
  articleId: string,
  result:
    | { status: "synced"; woocommerce_product_id: number }
    | { status: "error"; message: string }
) {
  const supabase = await createClient();
  const update =
    result.status === "synced"
      ? {
          wc_sync_status: "synced" as const,
          wc_sync_error: null,
          wc_last_synced_at: new Date().toISOString(),
          woocommerce_product_id: result.woocommerce_product_id,
        }
      : { wc_sync_status: "error" as const, wc_sync_error: result.message };

  const { error } = await supabase.from("articles").update(update).eq("id", articleId);
  if (error) throw error;
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/lib/services/online-sale.ts
git commit -m "feat: servicio de venta online (DB + storage) para articles"
```

---

### Task 9: Orquestador `publishArticle`

Junta todo: carga el artículo, sube la imagen si hace falta, decide
crear/actualizar, llama a WooCommerce, guarda el resultado. Sin test
unitario (mismo criterio que el resto de los servicios de integración del
proyecto — ver nota en el spec/plan header): se prueba manualmente contra
la tienda real en el Task 11.

**Files:**
- Create: `src/lib/woocommerce/sync.ts`

- [ ] **Step 1: Implementar**

```ts
// src/lib/woocommerce/sync.ts
import "server-only";
import { getArticle } from "@/lib/services/stock";
import { getPublicImageUrl, setSyncResult } from "@/lib/services/online-sale";
import { getTodayExchangeRate, toUsd } from "@/lib/fx/get-rate";
import { getWooCommerceClient } from "./client";
import { buildProductPayload } from "./payload";
import { determineSyncPlan } from "./sync-plan";

/** Convierte a la moneda nativa de la tienda (ARS) si el precio se cargó en USD. */
async function priceInStoreCurrency(amount: number, currency: "ARS" | "USD") {
  if (currency === "ARS") return amount;
  const rate = await getTodayExchangeRate();
  // toUsd/rate están pensados para ir a USD; para volver a ARS multiplicamos
  // por la misma cotización de venta.
  return amount * rate.usd_ars_sell;
}

export async function publishArticle(articleId: string): Promise<void> {
  const article = await getArticle(articleId);
  if (!article) throw new Error(`Artículo ${articleId} no encontrado`);
  if (!article.sale_price || !article.sale_price_currency) {
    throw new Error("El artículo no tiene precio de venta cargado");
  }

  try {
    const client = getWooCommerceClient();
    const salePriceArs = await priceInStoreCurrency(
      article.sale_price,
      article.sale_price_currency
    );

    const payload = buildProductPayload({
      name: article.name,
      sku: article.sku,
      sale_price: salePriceArs,
      description: article.description,
      wc_category_id: article.wc_category_id,
      image_url: article.image_path ? getPublicImageUrl(article.image_path) : null,
    });

    let wcMatchId: number | null = null;
    if (!article.woocommerce_product_id && article.sku) {
      const { data } = await client.get("products", { sku: article.sku });
      const matches = data as Array<{ id: number }>;
      wcMatchId = matches[0]?.id ?? null;
    }

    const plan = determineSyncPlan({
      woocommerce_product_id: article.woocommerce_product_id,
      wcMatchId,
    });

    let productId: number;
    if (plan.action === "update") {
      await client.put(`products/${plan.productId}`, payload);
      productId = plan.productId;
    } else {
      const { data } = await client.post("products", payload);
      productId = (data as { id: number }).id;
    }

    await setSyncResult(articleId, { status: "synced", woocommerce_product_id: productId });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Error desconocido";
    await setSyncResult(articleId, { status: "error", message });
  }
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/lib/woocommerce/sync.ts
git commit -m "feat: orquestador publishArticle (alta/update en WooCommerce)"
```

---

### Task 10: Server Actions + UI en la ficha de artículo

**Files:**
- Modify: `src/app/(app)/stock/actions.ts`
- Create: `src/components/stock/online-sale-section.tsx`
- Modify: `src/app/(app)/stock/[id]/page.tsx`

- [ ] **Step 1: Agregar las acciones**

Al final de `src/app/(app)/stock/actions.ts`, agregar los imports que
faltan arriba del archivo:

```ts
import { updateOnlineSaleSettings, uploadArticleImage } from "@/lib/services/online-sale";
import { publishArticle } from "@/lib/woocommerce/sync";
```

Y las dos acciones nuevas al final del archivo:

```ts
export async function saveOnlineSaleAction(articleId: string, formData: FormData) {
  const sell_online = formData.get("sell_online") === "on";
  const sale_price = formData.get("sale_price")
    ? Number(formData.get("sale_price"))
    : null;

  await updateOnlineSaleSettings(articleId, {
    sell_online,
    sale_price,
    sale_price_currency: sale_price ? (formData.get("sale_price_currency") as "ARS" | "USD") : null,
    description: (formData.get("description") as string) || null,
    wc_category_id: formData.get("wc_category_id") ? Number(formData.get("wc_category_id")) : null,
  });

  const image = formData.get("image") as File | null;
  if (image && image.size > 0) {
    await uploadArticleImage(articleId, image);
  }

  if (sell_online) {
    await publishArticle(articleId);
  }

  revalidatePath(`/stock/${articleId}`);
}

export async function retrySyncAction(articleId: string) {
  await publishArticle(articleId);
  revalidatePath(`/stock/${articleId}`);
}
```

- [ ] **Step 2: Crear el componente de UI**

```tsx
// src/components/stock/online-sale-section.tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { saveOnlineSaleAction, retrySyncAction } from "@/app/(app)/stock/actions";
import type { Article, WcCategory } from "@/lib/supabase/types";

const STATUS_LABEL: Record<Article["wc_sync_status"], string> = {
  pending: "Pendiente",
  synced: "Sincronizado",
  error: "Error",
};

const STATUS_VARIANT: Record<Article["wc_sync_status"], "secondary" | "default" | "destructive"> = {
  pending: "secondary",
  synced: "default",
  error: "destructive",
};

export function OnlineSaleSection({
  article,
  categories,
}: {
  article: Article;
  categories: WcCategory[];
}) {
  const [pending, setPending] = useState(false);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base">Venta online</CardTitle>
        <div className="flex items-center gap-2">
          <Badge variant={STATUS_VARIANT[article.wc_sync_status]}>
            {STATUS_LABEL[article.wc_sync_status]}
          </Badge>
          {article.wc_sync_status === "error" && (
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={async () => {
                setPending(true);
                await retrySyncAction(article.id);
                setPending(false);
              }}
            >
              Reintentar sync
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {article.wc_sync_status === "error" && article.wc_sync_error && (
          <p className="mb-4 text-sm text-destructive">{article.wc_sync_error}</p>
        )}
        <form
          action={async (formData) => {
            setPending(true);
            await saveOnlineSaleAction(article.id, formData);
            setPending(false);
          }}
          className="space-y-4"
        >
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="sell_online"
              defaultChecked={article.sell_online}
            />
            Vender en la web
          </label>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="sale_price">Precio de venta</Label>
              <Input
                id="sale_price"
                name="sale_price"
                type="number"
                min={0}
                step="0.01"
                defaultValue={article.sale_price ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sale_price_currency">Moneda</Label>
              <select
                id="sale_price_currency"
                name="sale_price_currency"
                defaultValue={article.sale_price_currency ?? "ARS"}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
              >
                <option value="ARS">ARS</option>
                <option value="USD">USD</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Descripción</Label>
            <textarea
              id="description"
              name="description"
              defaultValue={article.description ?? ""}
              className="min-h-20 w-full rounded-md border border-input bg-transparent p-2 text-sm"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="wc_category_id">Categoría WooCommerce</Label>
            <select
              id="wc_category_id"
              name="wc_category_id"
              defaultValue={article.wc_category_id ?? ""}
              className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
            >
              <option value="">Sin categoría</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="image">Foto</Label>
            <input id="image" name="image" type="file" accept="image/*" />
          </div>

          <Button type="submit" disabled={pending}>
            Guardar y publicar
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 3: Usarlo en la ficha de artículo**

En `src/app/(app)/stock/[id]/page.tsx`, importar y renderizar la sección
nueva, y traer las categorías de WooCommerce (con fallback a lista vacía
si la API no responde, para no romper la página si WooCommerce está
caído):

```ts
import { OnlineSaleSection } from "@/components/stock/online-sale-section";
import { listWcCategories } from "@/lib/woocommerce/categories";
```

```ts
const wcCategories = await listWcCategories().catch(() => []);
```

(agregar esa línea junto al resto de los `await` de la página, antes del
`return`) y agregar `<OnlineSaleSection article={article} categories={wcCategories} />`
como una tarjeta más dentro del `<div className="space-y-6">` del JSX,
después de la tarjeta de "Historial de movimientos".

- [ ] **Step 4: Typecheck y lint**

Run: `npx tsc --noEmit && npx eslint .`
Expected: sin errores.

- [ ] **Step 5: Commit**

```bash
git add src/app/\(app\)/stock/actions.ts src/app/\(app\)/stock/\[id\]/page.tsx src/components/stock/online-sale-section.tsx
git commit -m "feat: UI de venta online en la ficha de artículo"
```

---

### Task 11: Variables de entorno + prueba manual contra la tienda real

**Files:**
- Modify: `.env.example`
- Modify: `.env.local` (no se versiona)

- [ ] **Step 1: Documentar las variables nuevas**

Agregar a `.env.example`:

```
# WooCommerce (iterarg.com) — Fase 5, sync de precio/catálogo
# Generar en WordPress: WooCommerce → Ajustes → Avanzado → REST API →
# Agregar clave, con permisos Lectura/Escritura.
WC_URL=https://iterarg.com
WC_CONSUMER_KEY=
WC_CONSUMER_SECRET=
```

- [ ] **Step 2: Cargar las claves reales en `.env.local`**

Generar la clave en WordPress como se indica arriba y completar
`WC_CONSUMER_KEY` / `WC_CONSUMER_SECRET` en `.env.local` (no en
`.env.example`).

- [ ] **Step 3: Probar manualmente**

Con el server corriendo (`npm run dev`), entrar a la ficha de un artículo
que exista en WooCommerce con el mismo SKU, marcar "Vender en la web",
cargar precio y guardar. Verificar:
- El badge pasa a "Sincronizado".
- El producto en `https://iterarg.com/tienda-itera/` muestra el precio
  actualizado (no debería haberse creado un duplicado, al matchear por SKU).

Repetir con un artículo **sin** SKU o sin match: debería crear un producto
nuevo en WooCommerce (visible en WordPress → Productos).

- [ ] **Step 4: Commit**

```bash
git add .env.example
git commit -m "docs: variables de entorno de WooCommerce en .env.example"
```

---

## Spec coverage

- Esquema (§2 del spec): Task 2.
- Cliente + categorías (§3): Tasks 6, 7.
- Flujo de `publishArticle` — match por SKU, create/update, guardar
  estado, no bloquear el guardado local si falla (§3): Tasks 8, 9.
- Apagar "Vender en la web" sin borrar en WooCommerce (§3): cubierto por
  `saveOnlineSaleAction` — solo llama a `publishArticle` si `sell_online`
  es true; al desmarcarlo no se vuelve a tocar WooCommerce ni se borra
  `woocommerce_product_id` (Task 10).
- UI con badge de estado, reintento, campos del formulario (§4): Task 10.
- Variables de entorno (§5): Task 11.
- Fuera de alcance (§6, webhooks/stock/inbound): no se implementa nada de
  eso en este plan — correcto.
