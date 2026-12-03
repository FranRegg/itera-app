# Productos nuevos de tecnología con IA — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> Por pedido del usuario (eficiencia de tokens) el plan fija archivos, firmas y casos de test;
> el código se escribe una sola vez al implementar, con TDD.

**Goal:** Página `/precios/nuevo-producto` donde se escribe un modelo, la IA busca los datos en la web, se arma una vista previa editable con precios sugeridos y fotos estandarizadas, y se crea el producto variable en WooCommerce (borrador o publicado).

**Architecture:** Funciones puras en `src/lib/web-products/` (draft, combinaciones, payload WooCommerce, duplicados, sugerencia de precios) testeadas con vitest; procesamiento de imágenes con `sharp`; dos llamadas a Gemini (búsqueda con `googleSearch` → texto con fuentes; estructura en modo JSON); server actions; página cliente.

**Tech Stack:** Next.js 16 server actions, `@google/genai` 3.6 (`gemini-2.5-flash`), `sharp` 0.35, Supabase Storage (`product-images`, público), WooCommerce REST.

Spec: `docs/superpowers/specs/2026-12-03-productos-nuevos-ia-design.md`. Rama: `productos-nuevos-ia`.

---

## Datos verificados (2026-12-03)

- Categorías WooCommerce: **21** "📱 iPhone Nuevos", **38** "📱iPad", **35** "💻 MacBook".
- Atributos globales: **1** Almacenamiento (`pa_almacenamiento`), **4** Color (`pa_color`), **3** Condición (`pa_condicion`), 2 Batería (no se usa).
- Atributos locales en productos existentes: `Display` (opción `11"`), `RAM` (opción `16`).
- Variante existente: `attributes: [{id:1, option:"128GB"}, {id:4, option:"Morado"}, {id:0, name:"Display", option:"11\""}]`.
- Gemini: `config.tools: [{ googleSearch: {} }]`; fuentes en `candidates[0].groundingMetadata.groundingChunks[].web.{uri,title}`.
- Bucket `product-images` público; URL pública = `${NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/product-images/<path>` (ver `src/lib/services/online-sale.ts`).

---

## Task 1: Modelo del borrador y combinaciones (TDD) — `src/lib/web-products/draft.ts`

Tipos:
```ts
export type ProductDraft = {
  name: string;
  family: TechFamily;              // de tech-prices/normalize
  storages: string[];              // "256GB", "1TB"
  colors: string[];
  screens: string[];               // "11", "13" (sin comillas); [] si no aplica
  rams: string[];                  // "16", "24"; [] si no aplica
  description: string;             // texto plano, párrafos separados por línea en blanco
};
export type DraftConfig = { storage: string; screen: string | null; ram: string | null };
```
Funciones:
- `parseDraft(json: unknown): ProductDraft` — valida la salida de Gemini: `name` no vacío, `family` válida, al menos 1 almacenamiento y 1 color; normaliza almacenamientos a `"256GB"`/`"1TB"` (con `parseStorageGb`), saca duplicados y vacíos, pantallas a número entero como string (`parseScreen`, `attribute: true`), RAM a número como string. Lanza error claro si falta algo.
- `draftConfigs(d): DraftConfig[]` — producto cartesiano almacenamiento × pantalla × RAM (null si la lista está vacía), ordenado por pantalla, almacenamiento (GB) y RAM.
- `configLabel(c): string` — `"256GB"`, `"128GB · 11\""`, `"512GB · 16GB RAM"`.
- `configId(c): string` — `"256GB||"` (clave estable para precios).
- `categoryIdFor(family)` — `{ iphone: 21, ipad: 38, macbook: 35 }`.

Tests (`draft.test.ts`): parseo válido de iPhone; normaliza `"1 TB"`→`"1TB"` y `"13\""`→`"13"`; error sin colores; combinaciones iPhone (3 → 3), iPad (2 almac. × 2 pantallas → 4, orden), MacBook con RAM; labels.

Commit `feat: borrador de producto nuevo`.

## Task 2: Precios sugeridos y duplicados (TDD) — `src/lib/web-products/suggest.ts`

- `suggestPrices(draft, offers: StoredOffer[]): Record<configId, { lowest: number | null; matches: Partial<Record<CompetitorStore, StoreMatch>> }>` — arma `TechConfig` (`normalizeModel(family, name)`, `parseStorageGb`, screen, ram) y usa `matchOffers` / `lowestMatch` (etapa 2).
- `findDuplicate(draft, existing: { id: number; name: string; family: TechFamily }[]): { id; name } | null` — mismo `family` y mismo `normalizeModel(...).model` (+ pantalla si ambos la tienen en el nombre).

Tests: iPhone 18 Pro Max 256 con ofertas de 2 tiendas → lowest correcto; configuración sin ofertas → null; duplicado "iphone 17 Pro Max" vs borrador "iPhone 17 Pro Max" → encontrado; "iPhone 17" vs "iPhone 17 Pro" → no.

Commit `feat: precios sugeridos y detección de duplicados`.

## Task 3: Payload de WooCommerce (TDD) — `src/lib/web-products/payload.ts`

```ts
export type PhotoRef = { url: string; color: string };           // en orden
export type NewProductInput = {
  draft: ProductDraft;
  prices: Record<string, number | null>;                        // por configId
  photos: PhotoRef[];
  status: "draft" | "publish";
};
export function buildNewProduct(input): WcNewProduct;            // POST products
export function buildVariations(input, imageIdsByUrl: Map<string, number>): WcVariationCreate[];
```
- Producto: `type: "variable"`, `name`, `status`, `description` (cada párrafo en `<p>`, HTML escapado), `categories: [{ id: categoryIdFor }]`, `images: photos.map(p => ({ src: p.url }))`, `attributes`: `{id:1, variation:true, visible:true, options: storages}`, `{id:4, …colors}`, `{id:3, variation:false, visible:true, options:["Nuevo"]}`, y si hay pantallas `{name:"Display", variation:true, visible:true, options: screens.map(s => s+'"')}`, si hay RAM `{name:"RAM", …}`.
- Variantes: una por `draftConfigs × colors`; `regular_price` string o ausente si null; `stock_status: "instock"`; `attributes` con `{id:1, option}`, `{id:4, option}`, `{name:"Display", option}`; `image: { id }` de la primera foto de ese color (WooCommerce devuelve los ids de las imágenes creadas en el mismo orden que `images`).

Tests: atributos de iPhone (sin Display/RAM) e iPad (con Display); cantidad de variantes (2 almac. × 3 colores = 6); precio null → sin `regular_price`; imagen por color (color sin foto → sin `image`); descripción escapa `<` y arma `<p>`.

Commit `feat: armado del producto para WooCommerce`.

## Task 4: Imágenes — `src/lib/web-products/images.ts`

- `npm i sharp` (dependencia directa).
- `standardizeImage(input: Buffer): Promise<Buffer>` — `sharp(input).rotate().flatten({ background: "#fff" }).trim({ threshold: 12 })` → redimensiona a `fit: "inside"` en 1128×1128 (6 % de margen) → `extend` centrado a 1200×1200 blanco → `webp({ quality: 85 })`. Si `trim` falla (imagen uniforme), sigue sin trim.
- `validateUpload(file: { type: string; size: number })` — JPEG/PNG/WebP, ≤ 10 MB.
- Tests (`images.test.ts`, generando imágenes con sharp en memoria): rectángulo 800×400 con fondo blanco → 1200×1200 webp; PNG transparente → fondo blanco (pixel de esquina = blanco); validación de tipo/tamaño.

Commit `feat: estandarización de fotos de productos`.

## Task 5: IA — `src/lib/ai/gemini/product-research.ts` y `photo-colors.ts`

- `researchProduct(model: string): Promise<{ report: string; sources: { title: string; url: string }[] }>` — `generateContent` con `tools: [{ googleSearch: {} }]`; prompt en español: datos oficiales del modelo **nuevo** en Argentina/EE.UU. (almacenamientos, colores, pantalla, RAM, chip, cámaras, batería, destacados); "si un dato no aparece en las fuentes, no lo pongas". Fuentes de `groundingChunks` sin duplicados.
- `structureProduct(model, report): Promise<ProductDraft>` — modo JSON con `responseSchema`; incluye 2 descripciones reales recortadas (de #1001 y #1183) como ejemplos de estilo; resultado por `parseDraft`.
- `suggestPhotoColors(images: { mimeType; data: base64 }[], colors: string[]): Promise<(string | null)[]>` — visión, JSON `{ colors: string[] }` (uno por imagen, debe ser de la lista o null).
- Sin tests de red; la lógica testeable ya está en `parseDraft`.

Commit `feat: búsqueda de datos de productos con IA`.

## Task 6: Servicio, acciones y página

- `src/lib/services/new-product.ts`:
  - `listWebTechProducts()` (para duplicados; reutiliza categorías de `tech-products.ts`).
  - `uploadProductPhotos(files: File[]): Promise<string[]>` → `standardizeImage` → `product-images/web-products/<uuid>/<n>.webp` → URLs públicas.
  - `createWebProduct(input: NewProductInput)` → `POST products` → ids de imágenes → `POST products/{id}/variations/batch` (`create`) → `{ productId, permalink, variationErrors[] }`.
- `src/app/(app)/precios/nuevo-producto/actions.ts`: `researchProductAction(model)` → `{ draft, sources, duplicate, suggestions }`; `suggestPhotoColorsAction(formData)`; `createWebProductAction(formData)` (borrador JSON + precios + fotos con color en orden + status) → valida, sube fotos, crea; `revalidatePath("/precios")`.
- `src/app/(app)/precios/nuevo-producto/page.tsx` (server: lee `listCompetitorPrices` no hace falta, todo va por acción) + `src/components/prices/new-product-form.tsx` (cliente):
  - Paso 1: input modelo + "Buscar datos" (con estado "Buscando en la web… puede tardar ~30 s").
  - Paso 2: aviso de duplicado; nombre; chips editables (almacenamientos, colores, pantallas, RAM) con agregar/quitar; descripción (textarea); fuentes (links); tabla de precios por configuración (input + lowest + por tienda); fotos: input múltiple / arrastrar, miniaturas con select de color (sugerido por IA al soltar), botones ↑↓ y quitar; botones "Guardar como borrador" y "Publicar"; resultado con links.
- Botón "Cargar producto nuevo" en `tech-prices-panel.tsx` → `/precios/nuevo-producto`.
- Commit `feat: carga de productos nuevos con IA`.

## Task 7: Verificación

- `npm test`, `npx tsc --noEmit`, `npx eslint src`.
- Reiniciar dev limpio (matar :3000, `rm -rf .next/dev`).
- Usuario: cargar un modelo real como **borrador**, revisarlo en WordPress (atributos, variantes, fotos por color, precios en USD), y después borrarlo o publicarlo.
- Con OK: merge a `master`, push, borrar rama; actualizar memoria del proyecto (etapa 3 terminada).
