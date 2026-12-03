# Lista de precios → historias de Instagram — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> Por pedido del usuario (eficiencia de tokens) el plan fija archivos, firmas y casos de test;
> el código se escribe una sola vez al implementar, con TDD.

**Goal:** Sección "Lista de precios" (reemplaza "Importar Excel"): foto de la lista del proveedor → filas leídas por IA → precio sugerido con la competencia de usados → historias 1080×1920 descargables.

**Architecture:** Parsers de competencia ampliados con condición nuevo/usado (migración 0017). Funciones puras en `src/lib/price-list/` (parseo de la respuesta de IA, regla de precio, emparejamiento, agrupado en historias). Gemini lee la imagen. Route handler con `ImageResponse` genera cada PNG.

**Tech Stack:** Next.js 16 (`next/og`), Gemini `gemini-2.5-flash`, `sharp`, paquete `geist` (fuentes), vitest.

Spec: `docs/superpowers/specs/2026-12-03-lista-precios-historias-design.md`. Rama: `lista-precios`.

**Cambio del usuario (2026-12-03):** sin ícono de fuego; los destacados se marcan solo con borde naranja.

---

## Task 1: Competencia de usados

- `supabase/migrations/0017_competencia_usados.sql`: `condition text not null default 'new' check (condition in ('new','used'))` en `competitor_prices`.
- `types.ts`: `CompetitorPriceRow.condition: "new" | "used"`; `StoredOffer` (match.ts) gana `condition?`.
- `parsers.ts`: `CompetitorOffer` gana `condition: "new" | "used"`. Rosario Norte: `cond` "nuevo" → new; "usado"/"openbox" → used. iRosarioCentro: `iphone-nuevos`/`ipad`/`macbook` nuevos → new; `usados-premium` (familia iPhone) y model con "[USADA]" → used. Hutec: etiqueta "Usado premium" → used (sigue excluyendo "Proximamente"). `cheapestByConfig` agrupa también por condición.
- `competitors.ts`: guarda `condition`. `listCompetitorPrices(condition = "new")` filtra; tech-prices y nuevo-producto quedan con nuevos.
- Tests: actualizar cantidades de los fixtures (ahora incluyen usados) y casos de condición por tienda; Tecnología no ve usados.
- Commit `feat: precios de usados de la competencia`.

## Task 2: Lista del proveedor (TDD) — `src/lib/price-list/items.ts`

```ts
export type PriceListItem = {
  id: string; model: string; storage: string | null; battery: number | null;
  color: string | null; notes: string | null; costUsd: number; featured: boolean;
};
export function parsePriceList(json: unknown): PriceListItem[];
export function itemDetail(i): string;   // "128GB · Batería 87% · Negro"
export function chunkStories<T>(items: T[], size = 10): T[][];
```
- Costo: acepta número o texto ("u$d1.190" → 1190, "u$d230" → 230); sin costo o ≤ 0 → se descarta.
- Almacenamiento normalizado ("128GB"), batería 0–100, color en formato título ("NEGRO" → "Negro"), notas recortadas.
- Tests con filas del ejemplo real: iPhone 12 64GB 100% Rojo destacado u$d230; iPhone 17 256GB con "GARANTIA 10/2027" en notas; "u$d1.190" → 1190; "INGRESANDO" sin precio → descartada; `chunkStories` 22 → 10/10/2.
- Commit `feat: lectura de listas de precios`.

## Task 3: Regla de precio (TDD) — `src/lib/price-list/pricing.ts`

```ts
export function suggestPrice(costUsd: number, competitorLowest: number | null): number;
export function arsPrice(usd: number, dollar: number, rounding = 1000): number;   // roundUp
export function competitorForItem(item, offers: StoredOffer[]): StoreMatch & { store } | null; // usados, iPhone, mismo modelo + almacenamiento
```
- Casos: costo 300, comp 340 → 330; comp 360 → 330 (tope +30); comp 315 → 320 (piso +20); sin comp → 325 → redondeo: 320 (≥ min 320); costo 295 sin comp → 320 (320 ≥ 315); costo 295, comp 330 → 320 → 320; costo 1190 comp 1300 → 1220; redondeo nunca por debajo de min.
- `competitorForItem`: normaliza con `normalizeModel("iphone", model)` + `parseStorageGb`, solo `condition: "used"`, la más barata.
- Commit `feat: regla de precio de la lista`.

## Task 4: IA — `src/lib/ai/gemini/read-price-list.ts`

- `readPriceList(image: { mimeType; data }): Promise<PriceListItem[]>` con `withRetry`, modo JSON (`items[]` con model, storage, battery, color, notes, cost, featured), prompt: "lista de equipos de un proveedor argentino; columna DOLAR es el costo; 🔥 = featured; ignorá filas sin precio y la columna PESOS". Resultado por `parsePriceList`.
- Commit `feat: lectura de la imagen de la lista con IA`.

## Task 5: Historias — `src/app/lista-precios/historia/route.tsx`

- `npm i geist`; copiar `Geist-Regular.ttf`/`Geist-Bold.ttf` (o equivalentes) a `src/assets/fonts/`.
- `src/assets/story-bg.jpg`: plantilla recomprimida con sharp (1080×1920, JPEG q≈70, < 250 KB). `src/assets/story-logo.png`: logo 220 px.
- `POST` (JSON `{ title, date, page, pages, items: { model, detail, usd, ars, featured }[] }`, máx. 12 ítems, textos recortados; requiere sesión vía `createClient().auth.getUser()`) → `ImageResponse` 1080×1920 (`runtime = "nodejs"`): fondo (data URL), logo + título + fecha, tarjetas (blanco 88 %, radio 28, sombra suave; destacadas con borde naranja 4 px), "Historia N de M", pie con WhatsApp, Instagram y web (`SHOP`).
- `src/lib/price-list/story.ts` (puro): `storyPayload(items, prices, dollar, title, date)` → páginas listas para el route. Test de armado (formato US$ y $).
- Commit `feat: generación de historias de Instagram`.

## Task 6: Página y menú

- Borrar `src/app/(app)/importar-excel/` y, si nada más lo usa, `src/lib/import/` (con sus tests).
- `src/app/(app)/lista-precios/page.tsx` + `actions.ts`: `readPriceListAction(formData)` (imagen ≤ 10 MB → Gemini → ítems + ofertas de usados + dólar de precios). Errores como `{ error }`.
- `src/components/price-list/price-list-editor.tsx` (cliente): subir imagen, tabla editable (destacado, modelo, almacenamiento, batería, color, notas, costo, competencia con title, precio USD, pesos, borrar), "Recalcular precios" (respeta los editados), título, "Generar historias" → `fetch` POST al route por página → `URL.createObjectURL` → vista previa + "Descargar PNG" (`historia-1-de-3.png`).
- `main-nav.tsx`: "Importar Excel" → "Lista de precios" (`/lista-precios`, ícono `Images`).
- Commit `feat: sección lista de precios`.

## Task 7: Verificación

- `npm test`, `npx tsc --noEmit`, `npx eslint src`.
- Usuario: correr `0017`; en Precios → Tecnología "Actualizar competencia" (para traer usados); reiniciar dev limpio; probar con la lista de ejemplo; descargar historias y verlas en el celular.
- Con OK: merge a `master`, push, borrar rama.
