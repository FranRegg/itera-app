# Fase 3 — Importador de ITera.xlsx — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Subir `ITera.xlsx` una sola vez, revisar/corregir en pantalla lo que la IA y el parser detectaron de las solapas Stock y Trabajos, y confirmar para cargarlo todo en la base real.

**Architecture:** El archivo se parsea **del lado del cliente** (la librería `xlsx` corre en el browser, no hace falta mandar el archivo al server ni guardarlo en Storage). Solo dos cosas requieren el servidor: la sugerencia de nombres de cliente con Gemini (una sola llamada batch) y el commit final a la base (dos Server Actions). Todo el recorrido —subir, revisar Stock, revisar Trabajos, confirmar— vive en una sola página cliente con un estado de "paso" (wizard), para no tener que pasar ~250 filas parseadas entre rutas.

**Tech Stack:** `xlsx` (SheetJS, ya instalado) corriendo en el browser, `@google/genai` para la sugerencia de clientes, Supabase, Vitest para `parse-price.ts`.

**Spec:** `docs/superpowers/specs/2026-11-30-fase3-importador-excel-design.md`

**Nota sobre el diseño de rutas:** el spec menciona 3 páginas (`page.tsx` / `stock/page.tsx` / `trabajos/page.tsx`). Durante la planificación se simplificó a **una sola página con pasos internos**, porque los datos parseados no se persisten hasta confirmar — pasar ~250 filas entre rutas via query params o sessionStorage sería más complejo sin ningún beneficio. El comportamiento funcional (subir → revisar Stock → revisar Trabajos → confirmar) es idéntico al aprobado.

---

### Task 1: `parse-price.ts` (TDD, función pura)

Maneja los formatos reales mezclados de "Precio compra"/"Precio de venta" de
la solapa Stock. La celda puede llegar como `number` (Excel con formato
moneda, ej. `31226`) o como `string` (texto libre, ej. `"60usd ($84.000)"`).

**Files:**
- Create: `src/lib/import/parse-price.ts`
- Test: `src/lib/import/parse-price.test.ts`

- [ ] **Step 1: Escribir los tests (deben fallar)**

```ts
// src/lib/import/parse-price.test.ts
import { describe, expect, it } from "vitest";
import { parsePrice } from "./parse-price";

describe("parsePrice", () => {
  it("un número de Excel (formato moneda) es un monto en ARS", () => {
    expect(parsePrice(31226)).toEqual({ amount: 31226, currency: "ARS" });
  });

  it("parsea texto en pesos con $ y separador de miles", () => {
    expect(parsePrice(" $31,226.00")).toEqual({ amount: 31226, currency: "ARS" });
  });

  it("prioriza el monto en USD cuando hay un equivalente en pesos entre paréntesis", () => {
    expect(parsePrice("60usd ($84.000)")).toEqual({ amount: 60, currency: "USD" });
  });

  it("parsea USD sin espacio ni paréntesis", () => {
    expect(parsePrice("585usd")).toEqual({ amount: 585, currency: "USD" });
  });

  it("parsea USD con equivalente en pesos sin espacio ni símbolo", () => {
    expect(parsePrice("400usd(596000)")).toEqual({ amount: 400, currency: "USD" });
  });

  it("devuelve null para un rango ambiguo", () => {
    expect(parsePrice("40-45usd")).toBeNull();
  });

  it("devuelve null para string vacío o solo espacios", () => {
    expect(parsePrice("")).toBeNull();
    expect(parsePrice("   ")).toBeNull();
  });

  it("es insensible a mayúsculas en USD", () => {
    expect(parsePrice("250USD")).toEqual({ amount: 250, currency: "USD" });
  });
});
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `npm run test -- parse-price`
Expected: FAIL — `Cannot find module './parse-price'`

- [ ] **Step 3: Implementar**

```ts
// src/lib/import/parse-price.ts
export type ParsedPrice = { amount: number; currency: "ARS" | "USD" } | null;

export function parsePrice(raw: string | number): ParsedPrice {
  if (typeof raw === "number") {
    if (Number.isNaN(raw)) return null;
    return { amount: raw, currency: "ARS" };
  }

  const text = raw.trim();
  if (!text) return null;

  const lower = text.toLowerCase();
  const usdIndex = lower.indexOf("usd");

  if (usdIndex !== -1) {
    const before = text.slice(0, usdIndex);
    if (/\d\s*-\s*\d/.test(before)) return null; // rango ambiguo, ej. "40-45"
    const match = before.match(/(\d+(?:[.,]\d+)?)/);
    if (!match) return null;
    const amount = Number(match[1].replace(",", "."));
    if (Number.isNaN(amount)) return null;
    return { amount, currency: "USD" };
  }

  const cleaned = text.replace(/[^0-9.,]/g, "");
  if (!cleaned) return null;
  const amount = Number(cleaned.replace(/,/g, ""));
  if (Number.isNaN(amount)) return null;
  return { amount, currency: "ARS" };
}
```

- [ ] **Step 4: Correr los tests y verificar que pasan**

Run: `npm run test -- parse-price`
Expected: PASS (8 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/import/parse-price.ts src/lib/import/parse-price.test.ts
git commit -m "feat: parsePrice para los formatos mezclados del Excel (TDD)"
```

---

### Task 2: Tipos compartidos + parsers de las dos solapas

Funciones puras de mapeo fila-cruda → fila-tipada. Sin test unitario (igual
que el resto del parseo de filas en Fases 1/2/5 — ya acordado en el spec,
§7): se verifican con la prueba manual final del Task 11.

**Files:**
- Create: `src/lib/import/types.ts`
- Create: `src/lib/import/parse-stock-sheet.ts`
- Create: `src/lib/import/parse-trabajos-sheet.ts`

- [ ] **Step 1: Tipos compartidos**

```ts
// src/lib/import/types.ts
import type { ParsedPrice } from "./parse-price";

export type StockImportRow = {
  purchaseDate: string; // YYYY-MM-DD
  detail: string;
  observations: string;
  quantity: number;
  purchasePrice: ParsedPrice;
  salePrice: ParsedPrice;
  suggestedSold: boolean;
};

export type TrabajoImportRow = {
  jobDate: string; // YYYY-MM-DD
  description: string;
  observations: string;
  city: string;
  dolarCompra: number | null;
  dolarVenta: number | null;
  insumos: number | null;
  manoDeObra: number | null;
  total: number | null;
  suggestedClientName: string | null;
};
```

- [ ] **Step 2: Parser de la solapa Stock**

Columnas reales (en este orden, fila 0 es el encabezado):
`Fecha de compra, Detalles, Observaciones, Cantidad, Precio compra, Precio de venta`.

```ts
// src/lib/import/parse-stock-sheet.ts
import { parsePrice } from "./parse-price";
import type { StockImportRow } from "./types";

function toDateString(cell: unknown): string {
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function toText(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  return String(cell).trim();
}

function toQuantity(cell: unknown): number {
  const n = Number(cell);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function isRowEmpty(row: unknown[]): boolean {
  return row.every((cell) => cell === "" || cell === null || cell === undefined);
}

/** Recibe las filas crudas de la hoja (sin el encabezado) y las normaliza. */
export function parseStockSheet(rows: unknown[][]): StockImportRow[] {
  return rows
    .filter((row) => !isRowEmpty(row))
    .map((row) => {
      const observations = toText(row[2]);
      return {
        purchaseDate: toDateString(row[0]),
        detail: toText(row[1]),
        observations,
        quantity: toQuantity(row[3]),
        purchasePrice: parsePrice((row[4] as string | number) ?? ""),
        salePrice: parsePrice((row[5] as string | number) ?? ""),
        suggestedSold: /vendi/i.test(observations),
      };
    });
}
```

- [ ] **Step 3: Parser de la solapa Trabajos**

Columnas reales: `Fecha, Trabajo, Observaciones, Ciudad, Dolar compra,
Dolar venta, Insumos, Mano de Obra, Total`.

```ts
// src/lib/import/parse-trabajos-sheet.ts
import type { TrabajoImportRow } from "./types";

function toDateString(cell: unknown): string {
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function toText(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  return String(cell).trim();
}

function toNullableNumber(cell: unknown): number | null {
  if (cell === "" || cell === null || cell === undefined) return null;
  const n = Number(cell);
  return Number.isFinite(n) ? n : null;
}

function isRowEmpty(row: unknown[]): boolean {
  return row.every((cell) => cell === "" || cell === null || cell === undefined);
}

/** Recibe las filas crudas de la hoja (sin el encabezado) y las normaliza. */
export function parseTrabajosSheet(rows: unknown[][]): TrabajoImportRow[] {
  return rows
    .filter((row) => !isRowEmpty(row))
    .map((row) => ({
      jobDate: toDateString(row[0]),
      description: toText(row[1]),
      observations: toText(row[2]),
      city: toText(row[3]),
      dolarCompra: toNullableNumber(row[4]),
      dolarVenta: toNullableNumber(row[5]),
      insumos: toNullableNumber(row[6]),
      manoDeObra: toNullableNumber(row[7]),
      total: toNullableNumber(row[8]),
      suggestedClientName: null, // se completa con extractClientNames (Task 5)
    }));
}
```

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 5: Commit**

```bash
git add src/lib/import/types.ts src/lib/import/parse-stock-sheet.ts src/lib/import/parse-trabajos-sheet.ts
git commit -m "feat: parsers de las solapas Stock y Trabajos del Excel"
```

---

### Task 3: Migración — columnas nuevas en `jobs`

**Files:**
- Create: `supabase/migrations/0004_fase3_jobs_import_fields.sql`

- [ ] **Step 1: Escribir la migración**

```sql
-- supabase/migrations/0004_fase3_jobs_import_fields.sql
-- Fase 3 — campos para el histórico importado desde Excel.

alter table public.jobs
  add column city text,
  add column notes text,
  add column dolar_compra_rate numeric,
  add column dolar_venta_rate numeric,
  add column historical_materials_cost numeric;
```

- [ ] **Step 2: Aplicarla en Supabase**

Pegar el contenido en el SQL Editor del proyecto
(`https://supabase.com/dashboard/project/<project-ref>/sql/new`) y correrlo.
Verificar `Success. No rows returned` y las 5 columnas nuevas en
*Table Editor → jobs*.

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/0004_fase3_jobs_import_fields.sql
git commit -m "feat: columnas de Trabajos importados desde Excel"
```

---

### Task 4: Tipo `Job` en TypeScript

Todavía no existía un tipo `Job` (la tabla se creó en Fase 1 pero el módulo
de Trabajos nunca se construyó — solo un placeholder "Próximamente").

**Files:**
- Modify: `src/lib/supabase/types.ts`

- [ ] **Step 1: Agregar el tipo**

Agregar al final de `src/lib/supabase/types.ts`:

```ts
export type JobStatus = "pending" | "in_progress" | "done" | "delivered" | "cancelled";

export type Job = {
  id: string;
  job_date: string;
  client_name: string | null;
  client_phone: string | null;
  device_type: string | null;
  device_model: string | null;
  imei: string | null;
  description: string | null;
  deposit_amount: number;
  deposit_currency: Currency | null;
  labor_price: number;
  total_charged: number;
  currency: Currency;
  exchange_rate: number;
  account_id: string | null;
  status: JobStatus;
  warranty_until: string | null;
  import_hash: string | null;
  city: string | null;
  notes: string | null;
  dolar_compra_rate: number | null;
  dolar_venta_rate: number | null;
  historical_materials_cost: number | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/lib/supabase/types.ts
git commit -m "feat: tipo Job"
```

---

### Task 5: Sugerencia de nombres de cliente con Gemini (1 sola llamada)

**Files:**
- Create: `src/lib/ai/gemini/extract-client-names.ts`

- [ ] **Step 1: Implementar**

```ts
// src/lib/ai/gemini/extract-client-names.ts
import "server-only";
import { Type } from "@google/genai";
import { getGeminiClient } from "./client";

const MODEL = "gemini-2.5-flash";

const RESPONSE_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      index: { type: Type.INTEGER },
      client_name: { type: Type.STRING, nullable: true },
    },
    required: ["index"],
  },
};

const PROMPT = `Te paso una lista numerada de descripciones de trabajos de
un taller de reparación y venta de iPhones/PCs en Argentina. Para cada una,
si el texto menciona el nombre de una persona como cliente o comprador
(ej. "a Gustavo Brambilla", "Rami", "Isa"), devolvé ese nombre en
"client_name". Si no se menciona ningún nombre de persona, devolvé
client_name: null. Respondé un array JSON con un objeto por línea,
"index" igual al número de la lista (empezando en 0).`;

/**
 * Manda TODAS las descripciones en una sola llamada (no una por fila) y
 * devuelve el nombre sugerido por índice, o null si no se pudo determinar.
 */
export async function extractClientNames(descriptions: string[]): Promise<(string | null)[]> {
  const client = getGeminiClient();
  const numbered = descriptions.map((d, i) => `${i}: ${d}`).join("\n");

  const response = await client.models.generateContent({
    model: MODEL,
    contents: [{ role: "user", parts: [{ text: `${PROMPT}\n\n${numbered}` }] }],
    config: {
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  });

  const raw = response.text ?? "[]";
  const parsed = JSON.parse(raw) as Array<{ index: number; client_name?: string | null }>;

  const result = new Array<string | null>(descriptions.length).fill(null);
  for (const item of parsed) {
    if (item.index >= 0 && item.index < result.length) {
      result[item.index] = item.client_name ?? null;
    }
  }
  return result;
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/lib/ai/gemini/extract-client-names.ts
git commit -m "feat: sugerencia batch de nombres de cliente con Gemini"
```

---

### Task 6: Servicio de commit a la base

Esta es la única parte que escribe en la base. Igual que el resto de los
servicios de integración del proyecto, no lleva test unitario — se verifica
con la prueba manual del Task 11.

**Files:**
- Create: `src/lib/import/commit-import.ts`

- [ ] **Step 1: Implementar**

```ts
// src/lib/import/commit-import.ts
import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createArticle } from "@/lib/services/stock";
import { updateOnlineSaleSettings } from "@/lib/services/online-sale";
import { findBestArticleMatch } from "@/lib/services/invoice-matching";
import type { StockImportRow, TrabajoImportRow } from "./types";

export type ConfirmedStockRow = StockImportRow & { markedSold: boolean };

/**
 * Crea/reusa artículos y sus stock_movements para cada fila de Stock.
 * El matching es solo contra artículos creados DENTRO de esta misma
 * importación (no contra el catálogo preexistente) — ver spec §5.
 */
export async function confirmStockImport(rows: ConfirmedStockRow[]): Promise<{ created: number }> {
  const supabase = await createClient();
  const createdSoFar: { id: string; name: string }[] = [];
  let created = 0;

  for (const row of rows) {
    if (!row.detail) continue;

    let articleId = findBestArticleMatch(row.detail, createdSoFar);
    if (!articleId) {
      const article = await createArticle({ name: row.detail });
      createdSoFar.push({ id: article.id, name: article.name });
      articleId = article.id;
      created += 1;
    }

    if (row.purchasePrice) {
      const { amount, currency } = row.purchasePrice;
      const { error } = await supabase.from("stock_movements").insert({
        article_id: articleId,
        type: "purchase",
        quantity_delta: row.quantity,
        unit_price: amount,
        currency,
        exchange_rate: null,
        unit_price_usd: currency === "USD" ? amount : null,
        movement_date: row.purchaseDate,
        note: "Importado desde ITera.xlsx",
      });
      if (error) throw error;
    }

    if (row.markedSold) {
      const { error } = await supabase.from("stock_movements").insert({
        article_id: articleId,
        type: "sale",
        quantity_delta: -row.quantity,
        movement_date: row.purchaseDate,
        note: "Marcado como ya vendido al importar desde ITera.xlsx",
      });
      if (error) throw error;
    }

    if (row.salePrice) {
      await updateOnlineSaleSettings(articleId, {
        sell_online: false,
        sale_price: row.salePrice.amount,
        sale_price_currency: row.salePrice.currency,
        description: null,
        wc_category_id: null,
      });
    }
  }

  return { created };
}

export type ConfirmedTrabajoRow = TrabajoImportRow & { clientName: string | null };

function buildImportHash(row: ConfirmedTrabajoRow): string {
  return `${row.jobDate}|${row.description.slice(0, 80)}|${row.total ?? 0}`;
}

/**
 * Inserta un job por fila, con import_hash determinístico (fecha +
 * descripción + total) para que correr el importador dos veces por error
 * no duplique: se usa upsert con ignoreDuplicates sobre ese constraint
 * unique, que ya existe desde Fase 1.
 */
export async function confirmTrabajosImport(
  rows: ConfirmedTrabajoRow[]
): Promise<{ inserted: number }> {
  const supabase = await createClient();

  const payload = rows
    .filter((row) => row.description)
    .map((row) => ({
      job_date: row.jobDate,
      description: row.description,
      notes: row.observations || null,
      city: row.city || null,
      client_name: row.clientName,
      labor_price: row.manoDeObra ?? 0,
      historical_materials_cost: row.insumos,
      total_charged: row.total ?? 0,
      currency: "ARS" as const,
      dolar_compra_rate: row.dolarCompra,
      dolar_venta_rate: row.dolarVenta,
      status: "delivered" as const,
      import_hash: buildImportHash(row),
    }));

  const { error, count } = await supabase
    .from("jobs")
    .upsert(payload, { onConflict: "import_hash", ignoreDuplicates: true, count: "exact" });
  if (error) throw error;

  return { inserted: count ?? payload.length };
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/lib/import/commit-import.ts
git commit -m "feat: commit a la base de Stock y Trabajos importados"
```

---

### Task 7: Server Actions

**Files:**
- Create: `src/app/(app)/importar-excel/actions.ts`

- [ ] **Step 1: Implementar**

```ts
// src/app/(app)/importar-excel/actions.ts
"use server";

import { extractClientNames } from "@/lib/ai/gemini/extract-client-names";
import {
  confirmStockImport,
  confirmTrabajosImport,
  type ConfirmedStockRow,
  type ConfirmedTrabajoRow,
} from "@/lib/import/commit-import";

export async function suggestClientNamesAction(descriptions: string[]): Promise<(string | null)[]> {
  if (descriptions.length === 0) return [];
  return extractClientNames(descriptions);
}

export async function confirmStockImportAction(rows: ConfirmedStockRow[]) {
  return confirmStockImport(rows);
}

export async function confirmTrabajosImportAction(rows: ConfirmedTrabajoRow[]) {
  return confirmTrabajosImport(rows);
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/app/\(app\)/importar-excel/actions.ts
git commit -m "feat: server actions del importador de Excel"
```

---

### Task 8: Página del importador — subir y revisar Stock

**Files:**
- Create: `src/app/(app)/importar-excel/page.tsx`

- [ ] **Step 1: Implementar el primer tramo (subir + parsear + revisar Stock)**

```tsx
// src/app/(app)/importar-excel/page.tsx
"use client";

import { useState } from "react";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { parseStockSheet } from "@/lib/import/parse-stock-sheet";
import { parseTrabajosSheet } from "@/lib/import/parse-trabajos-sheet";
import type { StockImportRow, TrabajoImportRow } from "@/lib/import/types";
import {
  confirmStockImportAction,
  confirmTrabajosImportAction,
  suggestClientNamesAction,
} from "./actions";

type Step = "upload" | "review-stock" | "review-trabajos" | "done";

export default function ImportarExcelPage() {
  const [step, setStep] = useState<Step>("upload");
  const [stockRows, setStockRows] = useState<(StockImportRow & { markedSold: boolean })[]>([]);
  const [trabajoRows, setTrabajoRows] = useState<
    (TrabajoImportRow & { clientName: string | null })[]
  >([]);
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<{ stock: number; trabajos: number } | null>(null);

  async function handleFile(file: File) {
    setLoading(true);
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array", cellDates: true });

    const stockSheet = workbook.Sheets["Stock"];
    const stockAoa = XLSX.utils.sheet_to_json<unknown[]>(stockSheet, { header: 1, raw: true });
    const parsedStock = parseStockSheet(stockAoa.slice(1));
    setStockRows(parsedStock.map((r) => ({ ...r, markedSold: r.suggestedSold })));

    const trabajosSheet = workbook.Sheets["Trabajos"];
    const trabajosAoa = XLSX.utils.sheet_to_json<unknown[]>(trabajosSheet, {
      header: 1,
      raw: true,
    });
    const parsedTrabajos = parseTrabajosSheet(trabajosAoa.slice(1));

    const suggestions = await suggestClientNamesAction(parsedTrabajos.map((r) => r.description));
    setTrabajoRows(
      parsedTrabajos.map((r, i) => ({ ...r, clientName: suggestions[i] ?? null }))
    );

    setLoading(false);
    setStep("review-stock");
  }

  if (step === "upload") {
    return (
      <div className="mx-auto max-w-lg">
        <Card>
          <CardHeader>
            <CardTitle>Importar ITera.xlsx</CardTitle>
            <p className="text-sm text-muted-foreground">
              Migración inicial de las solapas Stock y Trabajos. Se hace una sola vez.
            </p>
          </CardHeader>
          <CardContent>
            <Input
              type="file"
              accept=".xlsx"
              disabled={loading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
              }}
            />
            {loading && (
              <p className="mt-4 text-sm text-muted-foreground">
                Leyendo el archivo y sugiriendo nombres de cliente con IA...
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (step === "review-stock") {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Revisar Stock ({stockRows.length} filas)</h1>
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Detalle</TableHead>
                  <TableHead>Cant.</TableHead>
                  <TableHead>Compra</TableHead>
                  <TableHead>Venta</TableHead>
                  <TableHead>Ya vendido</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stockRows.map((row, i) => (
                  <TableRow key={i}>
                    <TableCell>
                      <Input
                        value={row.detail}
                        onChange={(e) =>
                          setStockRows((prev) =>
                            prev.map((r, idx) => (idx === i ? { ...r, detail: e.target.value } : r))
                          )
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        value={row.quantity}
                        onChange={(e) =>
                          setStockRows((prev) =>
                            prev.map((r, idx) =>
                              idx === i ? { ...r, quantity: Number(e.target.value) } : r
                            )
                          )
                        }
                      />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {row.purchasePrice ? `${row.purchasePrice.currency} ${row.purchasePrice.amount}` : "—"}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {row.salePrice ? `${row.salePrice.currency} ${row.salePrice.amount}` : "—"}
                    </TableCell>
                    <TableCell>
                      <input
                        type="checkbox"
                        checked={row.markedSold}
                        onChange={(e) =>
                          setStockRows((prev) =>
                            prev.map((r, idx) =>
                              idx === i ? { ...r, markedSold: e.target.checked } : r
                            )
                          )
                        }
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Button onClick={() => setStep("review-trabajos")}>Siguiente: revisar Trabajos</Button>
      </div>
    );
  }

  if (step === "review-trabajos") {
    return (
      <TrabajosReviewStep
        rows={trabajoRows}
        setRows={setTrabajoRows}
        loading={loading}
        onConfirm={async () => {
          setLoading(true);
          const stockResult = await confirmStockImportAction(stockRows);
          const trabajosResult = await confirmTrabajosImportAction(trabajoRows);
          setSummary({ stock: stockResult.created, trabajos: trabajosResult.inserted });
          setLoading(false);
          setStep("done");
        }}
      />
    );
  }

  return (
    <Card>
      <CardContent className="pt-6">
        <p className="text-lg font-semibold">Importación terminada</p>
        <p className="text-sm text-muted-foreground">
          {summary?.stock} artículos creados en Stock, {summary?.trabajos} trabajos cargados.
        </p>
      </CardContent>
    </Card>
  );
}

function TrabajosReviewStep({
  rows,
  setRows,
  loading,
  onConfirm,
}: {
  rows: (TrabajoImportRow & { clientName: string | null })[];
  setRows: React.Dispatch<React.SetStateAction<(TrabajoImportRow & { clientName: string | null })[]>>;
  loading: boolean;
  onConfirm: () => void;
}) {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Revisar Trabajos ({rows.length} filas)</h1>
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Trabajo</TableHead>
                <TableHead>Ciudad</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, i) => (
                <TableRow key={i}>
                  <TableCell className="text-xs">{row.jobDate}</TableCell>
                  <TableCell>
                    <Input
                      value={row.description}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r, idx) =>
                            idx === i ? { ...r, description: e.target.value } : r
                          )
                        )
                      }
                    />
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{row.city}</TableCell>
                  <TableCell>
                    <Input
                      value={row.clientName ?? ""}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((r, idx) =>
                            idx === i ? { ...r, clientName: e.target.value || null } : r
                          )
                        )
                      }
                    />
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{row.total}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Button onClick={onConfirm} disabled={loading} size="lg">
        {loading ? "Importando..." : "Confirmar e importar todo"}
      </Button>
    </div>
  );
}
```

- [ ] **Step 2: Typecheck y lint**

Run: `npx tsc --noEmit && npx eslint .`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/app/\(app\)/importar-excel/page.tsx
git commit -m "feat: página del importador (subida + revisión Stock/Trabajos + confirmar)"
```

---

### Task 9: Nav + build completo

**Files:**
- Modify: `src/app/(app)/layout.tsx`

- [ ] **Step 1: Agregar el link al nav**

En `src/app/(app)/layout.tsx`, agregar `{ href: "/importar-excel", label: "Importar Excel" }`
al array `NAV_ITEMS`, después de `/recomendaciones`.

- [ ] **Step 2: Build completo**

Run: `npm run test && npx tsc --noEmit && npx eslint . && npm run build`
Expected: todo en verde, sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/app/\(app\)/layout.tsx
git commit -m "feat: agregar Importar Excel a la navegación"
```

---

### Task 10: Prueba manual contra el Excel real

- [ ] **Step 1:** Con `npm run dev` corriendo, entrar a `/importar-excel` y
subir `C:\Users\Usuario\Desktop\ITera.xlsx`.

- [ ] **Step 2:** Verificar en la revisión de Stock:
- Las ~15 filas con "se vendió" en Observaciones aparecen con el checkbox
  "Ya vendido" tildado solo.
- Los precios en dólares (`585usd`, `60usd ($84.000)`) se ven como `USD 585`,
  `USD 60`.
- Las filas con rango (`40-45usd`) muestran "—" en Venta (quedó sin
  parsear, corregible a mano ahí mismo).

- [ ] **Step 3:** Verificar en la revisión de Trabajos que al menos algunas
filas tengan un nombre de cliente sugerido (ej. la fila de "Armado de disco
externo PS5 a Gustavo Brambilla" debería sugerir "Gustavo Brambilla").

- [ ] **Step 4:** Confirmar la importación. Verificar en `/stock` que
aparecieron los artículos nuevos, y que un artículo comprado varias veces
(ej. "Cargador 20W Apple") tiene **un solo** artículo con varios movimientos
de compra en su historial (no 3 artículos duplicados).

- [ ] **Step 5:** Correr la query de verificación en el SQL Editor de
Supabase:

```sql
select count(*) from public.jobs where import_hash is not null;
select count(*) from public.articles where created_at > now() - interval '1 hour';
```

Confirmar que los conteos son razonables (jobs ≈ 149 menos filas vacías,
artículos ≈ 100 o menos si hubo consolidación por nombre repetido).

- [ ] **Step 6:** Correr el importador una segunda vez con el mismo archivo
y confirmar que **no se duplican** los trabajos (el conteo de
`public.jobs` no cambia tras la segunda corrida) — verifica el
`import_hash` + `ignoreDuplicates`. Los artículos de Stock sí se van a
duplicar en este re-test manual (Task no contempla dedup de Stock entre
corridas, está fuera de alcance por spec §8) — si eso pasa, es esperado;
limpiar esos duplicados de prueba a mano desde `/stock` antes de dar por
terminada la fase.

---

## Spec coverage

- `parse-price.ts` con los 6 casos reales (§4): Task 1.
- Parseo de ambas solapas (§5 paso 1, §6 paso 1): Task 2.
- Columnas nuevas en `jobs` (§3): Task 3.
- Matching contra artículos de la misma corrida reusando
  `findBestArticleMatch` (§5 paso 2): Task 6.
- Pantalla de revisión editable con checkbox "Ya vendido" (§5 paso 3) y
  cliente sugerido editable (§6 paso 2): Task 8.
- Confirmación: compra + venta balanceada si "ya vendido", `sale_price` del
  artículo (§5 paso 4); `import_hash` con dedup (§6 paso 3): Task 6.
- Sugerencia de cliente en una sola llamada a Gemini (§6 paso 1): Task 5.
- Fuera de alcance (§8): no se construye sincronización recurrente, no se
  crean `job_parts`, no hay UI de carga diaria de trabajos nuevos — correcto,
  ningún task de este plan los toca.
