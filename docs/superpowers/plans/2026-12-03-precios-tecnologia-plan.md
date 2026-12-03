# Precios de tecnología con competencia — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> Por pedido del usuario (eficiencia de tokens) el plan fija archivos, firmas y casos de test;
> el código se escribe una sola vez al implementar, con TDD.

**Goal:** Pestaña "Tecnología" en Precios que muestra, por configuración (sin color) de los productos variables de tecnología de la web, tu precio USD, el de 3 competidores, días sin revisar, y sube precios nuevos en lote.

**Architecture:** Funciones puras en `src/lib/tech-prices/` (normalización, parsers de cada tienda, agrupamiento) testeadas con fixtures reales recortados. Servicio de servidor que lee la competencia y guarda en Supabase, y módulo WooCommerce que lee variantes y escribe precios con `variations/batch`. UI cliente en `/precios`.

**Tech Stack:** Next.js 16 server actions, Supabase, `@woocommerce/woocommerce-rest-api`, vitest.

Spec: `docs/superpowers/specs/2026-12-03-precios-tecnologia-design.md`. Rama: `precios-tecnologia`.

---

## Formas de datos verificadas (2026-12-03)

- **Rosario Norte** `/api/stock` → `{ items: [{ cat: "iphone"|"ipad"|"mac"|…, fam, spec, color, cond: "nuevo"|"openbox"|"usado", usd }] }`.
  `fam` ej. `"iPhone 18 Pro Max"`, `"iPad 11 A16 11″"`, `"iPad mini 7 A17 Pro 8.3″ (Wi-Fi + Cellular)"`, `"MacBook Air M5 13″"`. `spec` ej. `"256 GB"`, `"1 TB"`, `"512 GB · 16 GB de RAM"`.
- **iRosarioCentro** `/api/products` → `{ products: [{ model, capacity (GB, número), condition: "Nuevo"|"Usado", priceUSD (puede ser null), category: "iphone-nuevos"|"ipad"|"macbook"|… }] }`.
  `model` ej. `"18 Pro Max"` (sin "iPhone"), `"iPad Pro M5 11''"`, `"Air M2 15\""`, `"Neo"`, `"[USADA] Air M2 15\""`.
- **Hutec** `/productos.js` (catálogo vivo; `planilla: ""`) → bloques `{ nombre: "…", categoria: "Celulares"|"Tablets"|"Notebooks"|…, precioUsd: N|null, ejes: [JSON en una línea], etiqueta: "Usado premium"|"Consultar stock"|"Proximamente"|"" }`.
  `ejes` ej. `[{"que":"Almacenamiento","valores":["256 GB"]},{"que":"Pantalla","valores":["11\""]},{"que":"Procesador","valores":["M4"]},{"que":"Color",…}]`. **No se ejecuta**: se parte por bloques y se extraen campos con regex; `ejes` con `JSON.parse` de esa línea.
- **Tu web**: productos `type=variable` en categorías "📱 iPhone Nuevos", "📱iPad", "💻 MacBook". Atributos de variante: Almacenamiento (`"256GB"`, `"1TB"`), Color, Condición, Display (`"11\""` o `"11"`), RAM (`"16"`). Nombres: `"iphone 17 Pro Max"`, `"iPhone 17 Air"`, `"iPad Pro (M5)"`, `"iPad 11 A16"`, `"MacBook Air M5 13\""`, `"Macbook Neo"`.

---

## Task 1: Migración y tipos

- Create `supabase/migrations/0015_precios_competencia.sql`: tablas `competitor_prices (store, key, ram, name, price_usd, read_at; pk store+key+ram via unique index con coalesce)` — usar `id uuid default gen_random_uuid()` como pk y `unique (store, key, ram_key)` donde `ram_key int not null default 0`; y `competitor_reads (store pk, last_ok_at, last_error, last_error_at)`. RLS `authenticated_full_access` en ambas.
- Modify `src/lib/supabase/types.ts`: `CompetitorStore = "rosario_norte" | "irosariocentro" | "hutec"`, `CompetitorPriceRow`, `CompetitorReadRow`.
- Commit `feat: esquema de precios de competencia`.

## Task 2: Normalización (TDD) — `src/lib/tech-prices/normalize.ts`

Tipos: `TechFamily = "iphone"|"ipad"|"macbook"`; `TechConfig = { family; model: string; storageGb: number; screen: string|null; ramGb: number|null }`.

Funciones:
- `parseStorageGb(text: string): number|null` — `"256GB"`/`"256 GB"`→256, `"1TB"`/`"1 TB"`→1024, `"512 GB · 16 GB de RAM"`→512 (el primero), número→igual.
- `parseRamGb(text: string): number|null` — `"512 GB · 16 GB de RAM"`→16, `"16"`→16, `""`→null.
- `parseScreen(text: string): string|null` — `11″`, `11''`, `11"`, `"13"`, `8.3″`→`"11"`/`"13"`/`"8.3"`; null si no hay comillas y no es un valor de atributo Display.
- `normalizeModel(family, rawName): { model; screen|null }` — minúsculas; saca familia ("iphone", "ipad", "macbook", "mac book"), "apple", paréntesis, `(wi-fi…)`, almacenamiento, pantalla entre comillas (la devuelve aparte); colapsa espacios. Alias: `"17 air"`→`"air"`.
- `configKey(c)` = `${family}|${model}|${storageGb}` (pantalla y RAM van aparte).
- `sameConfig(a, b)`: igual `configKey` y (`screen` igual o alguno null) y (`ramGb` igual o alguno null).

Tests (`normalize.test.ts`), entre otros:
- `"iphone 17 Pro Max"`, `"17 Pro Max"`, `"iPhone 17 Pro Max"` → model `"17 pro max"`.
- `"iPhone 17 Air"` y `"iPhone Air"` → `"air"`.
- `"iPad Pro (M5)"` + Display `"11"` ≡ `"iPad Pro M5 11''"` → model `"pro m5"`, screen `"11"`.
- `"iPad 11 A16"` (sin Display) vs `"iPad 11 A16 11″"` → mismo model `"11 a16"`, `sameConfig` true (screen null en uno).
- `"MacBook Air M5 13\""` ≡ `"MacBook Air M5 13″"` → model `"air m5"`, screen `"13"`.
- RAM: ours 16 vs comp 24 → false; ours null vs comp 16 → true.
- Commit `feat: normalización de modelos de tecnología`.

## Task 3: Parsers de competencia (TDD) — `src/lib/tech-prices/parsers.ts`

`CompetitorOffer = { config: TechConfig; name: string; priceUsd: number }`.
- `parseRosarioNorte(json)`: solo `cond === "nuevo"` y `cat` en iphone/ipad/mac; descarta `fam` con "cellular"; `name = fam + " " + spec`.
- `parseIRosarioCentro(json)`: solo `condition === "Nuevo"`, `priceUSD` no null, category `iphone-nuevos`→iphone, `ipad`, `macbook`; descarta model con "usad"; familia por categoría.
- `parseHutec(text)`: bloques de `PRODUCTOS`; solo categorías Celulares(iPhone)/Tablets(iPad)/Notebooks(MacBook) con nombre de la familia; excluye `etiqueta` "Usado premium" y "Proximamente"; `precioUsd` no null; almacenamiento/pantalla/procesador de `ejes`; si el procesador no está en el nombre se agrega al modelo (`"iPad Air"` + M4 → `"air m4"`).
- `cheapestByConfig(offers)`: una oferta por (`configKey`, screen, ram), la más barata.
- Fixtures: `src/lib/tech-prices/__fixtures__/rosario-norte.json`, `irosariocentro.json`, `hutec.js` recortados de las respuestas reales (incluir nuevos, usados, cellular, null, "[USADA]").
- Tests: cantidades esperadas por fixture, exclusiones, un caso concreto por tienda (modelo/almacenamiento/precio).
- Commit `feat: lectores de precios de la competencia`.

## Task 4: Agrupamiento de tu web (TDD) — `src/lib/tech-prices/group.ts`

- `WebVariation = { id; price: number|null; dateModified: string; attrs: Record<string,string> }`.
- `TechRow = { productId; productName; config: TechConfig; label: string; price: number|null (null si varía); varies: boolean; colors: { variationId; color; price }[]; lastModified: string }`.
- `groupVariations(product: {id; name; family}, variations)`: agrupa por todo menos Color (y Condición "Nuevo"); `label` ej. `"256GB · 11\""`.
- `daysSince(iso, now)` en días enteros.
- Tests: iPhone 17 Pro Max real (6 variantes → 2 filas; 512GB varía por color; 256GB varía); iPad Air M4 (13 → 6 filas); días.
- Commit `feat: agrupar variantes por configuración`.

## Task 5: Servicios (servidor)

- `src/lib/woocommerce/tech-products.ts`: `listTechRows()` (categorías por nombre que contenga iPhone/iPad/MacBook; productos `type=variable`, `status=publish`; variaciones `per_page=100`) y `updateVariationPrices(productId, updates: {id; price}[])` con `products/{id}/variations/batch` (`regular_price` string).
- `src/lib/services/competitors.ts`: `readCompetitors()` (las 3 en paralelo con `Promise.allSettled`, timeout 15 s, `cache: "no-store"`, user-agent genérico; por tienda OK → reemplaza filas + `last_ok_at`; error → `last_error`), `listCompetitorOffers()`, `listCompetitorReads()`, `isCompetitorReadDue(reads, today)`.
- Commit `feat: servicios de competencia y precios de variantes`.

## Task 6: Acciones y UI

- `src/app/(app)/precios/tech-actions.ts`: `readCompetitorsAction()`, `runDailyCompetitorsAction()` (solo si toca), `saveTechPricesAction(changes: {productId; variationIds: number[]; price}[])` (valida > 0, agrupa por producto, batch; devuelve `{ updated; errors[] }`).
- `src/components/prices/tech-prices-panel.tsx` (cliente): aviso de vencidos (>7 días), dólar de referencia, estado de tiendas + "Actualizar competencia" (y autoStart diario), tabla con inputs, filas marcadas, desplegable por color, "Subir cambios a la web" y resumen.
- `src/app/(app)/precios/page.tsx`: tercera pestaña "Tecnología" (con conteo de vencidos en el trigger); el server arma `rows` (con ofertas emparejadas por `sameConfig`) y pasa al panel. Si WooCommerce falla, la pestaña muestra el error sin romper las otras.
- Commit `feat: pestaña de precios de tecnología`.

## Task 7: Verificación

- `npm test`, `npx tsc --noEmit`, `npx eslint src`.
- Usuario: correr `0015`; reiniciar dev limpio (matar :3000, `rm -rf .next/dev`); abrir Precios → Tecnología; controlar 3–4 filas contra las tiendas; cambiar un precio y verlo en la web.
- Con OK: merge a `master`, push, borrar rama.
