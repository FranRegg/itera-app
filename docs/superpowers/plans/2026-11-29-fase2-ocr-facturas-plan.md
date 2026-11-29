# Fase 2 — OCR de facturas con Gemini — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Subir una foto/PDF de una factura, que Gemini extraiga los ítems, revisarlos/vincularlos en una pantalla editable, y confirmar para impactar el stock usando la función atómica `fn_confirm_invoice` ya creada en Fase 1.

**Architecture:** Server Actions orquestan: subida a Storage (bucket privado `invoices`) → extracción con `@google/genai` (JSON estructurado vía `responseSchema`) → matching automático por nombre contra artículos activos → pantalla de revisión editable → confirmación transaccional. El parseo de la respuesta de Gemini y el matching por nombre son funciones puras, testeadas con Vitest; el resto sigue el patrón sin tests de `src/lib/services/*` ya establecido en Fases 1 y 5.

**Tech Stack:** `@google/genai` (Gemini 2.5 Flash), Supabase (Postgres + Storage), Next.js Server Actions, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-29-fase2-ocr-facturas-design.md`

---

### Task 1: Migración — bucket de facturas + columna de proveedor

**Files:**
- Create: `supabase/migrations/0003_fase2_invoices.sql`

- [ ] **Step 1: Escribir la migración**

```sql
-- supabase/migrations/0003_fase2_invoices.sql
-- Fase 2 — bucket privado para fotos/PDF de facturas + proveedor en texto libre
-- (el vínculo a la tabla suppliers queda fuera de alcance de esta fase).

alter table public.invoices
  add column supplier_name text;

insert into storage.buckets (id, name, public)
values ('invoices', 'invoices', false)
on conflict (id) do nothing;

create policy "authenticated_upload_invoices"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'invoices');

create policy "authenticated_read_invoices"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'invoices');
```

- [ ] **Step 2: Aplicarla en Supabase**

Pegar el contenido en el SQL Editor del proyecto
(`https://supabase.com/dashboard/project/<project-ref>/sql/new`) y correrlo.
Verificar `Success. No rows returned`, la columna `supplier_name` en
*Table Editor → invoices*, y el bucket `invoices` (privado) en *Storage*.

(Alternativa con la CLI, si el proyecto está linkeado: `npx supabase db push`.)

- [ ] **Step 3: Commit**

```bash
git add supabase/migrations/0003_fase2_invoices.sql
git commit -m "feat: bucket de facturas + columna supplier_name"
```

---

### Task 2: Tipos TypeScript

**Files:**
- Modify: `src/lib/supabase/types.ts`

- [ ] **Step 1: Agregar los tipos de factura**

Agregar al final de `src/lib/supabase/types.ts`:

```ts
export type InvoiceStatus = "draft" | "confirmed";
export type InvoiceItemMatchStatus = "new" | "linked" | "ignored";

export type Invoice = {
  id: string;
  supplier_id: string | null;
  supplier_name: string | null;
  invoice_date: string;
  total_amount: number | null;
  currency: Currency;
  exchange_rate: number;
  storage_path: string | null;
  ocr_raw: unknown | null;
  status: InvoiceStatus;
  created_by: string | null;
  created_at: string;
};

export type InvoiceItem = {
  id: string;
  invoice_id: string;
  article_id: string | null;
  raw_description: string;
  quantity: number;
  unit_price: number;
  match_status: InvoiceItemMatchStatus;
  created_at: string;
};
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/lib/supabase/types.ts
git commit -m "feat: tipos de Invoice e InvoiceItem"
```

---

### Task 3: Parseo de la respuesta de Gemini (TDD, función pura)

Separa el parseo/validación del JSON que devuelve Gemini de la llamada de
red — así se puede testear sin pegarle a la API real.

**Files:**
- Create: `src/lib/ai/gemini/extraction-schema.ts`
- Test: `src/lib/ai/gemini/extraction-schema.test.ts`

- [ ] **Step 1: Escribir los tests (deben fallar)**

```ts
// src/lib/ai/gemini/extraction-schema.test.ts
import { describe, expect, it } from "vitest";
import { parseExtractionResponse } from "./extraction-schema";

describe("parseExtractionResponse", () => {
  it("parsea una respuesta válida con varios ítems", () => {
    const json = JSON.stringify({
      invoice_date: "2026-11-20",
      currency: "ARS",
      supplier_name: "Distribuidora XYZ",
      items: [
        { description: "Batería autoprogramable iPhone 12", quantity: 5, unit_price: 8000 },
        { description: "Pantalla iPhone 13", quantity: 2, unit_price: 25000 },
      ],
    });

    const result = parseExtractionResponse(json);

    expect(result).toEqual({
      invoice_date: "2026-11-20",
      currency: "ARS",
      supplier_name: "Distribuidora XYZ",
      items: [
        { description: "Batería autoprogramable iPhone 12", quantity: 5, unit_price: 8000 },
        { description: "Pantalla iPhone 13", quantity: 2, unit_price: 25000 },
      ],
    });
  });

  it("acepta supplier_name ausente como null", () => {
    const json = JSON.stringify({
      invoice_date: "2026-11-20",
      currency: "USD",
      items: [{ description: "Cable USB-C", quantity: 1, unit_price: 3 }],
    });

    const result = parseExtractionResponse(json);
    expect(result.supplier_name).toBeNull();
  });

  it("tira error si falta invoice_date", () => {
    const json = JSON.stringify({ currency: "ARS", items: [] });
    expect(() => parseExtractionResponse(json)).toThrow();
  });

  it("tira error si currency no es ARS ni USD", () => {
    const json = JSON.stringify({ invoice_date: "2026-11-20", currency: "EUR", items: [] });
    expect(() => parseExtractionResponse(json)).toThrow();
  });

  it("tira error si el JSON está mal formado", () => {
    expect(() => parseExtractionResponse("esto no es json")).toThrow();
  });
});
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `npm run test -- extraction-schema`
Expected: FAIL — `Cannot find module './extraction-schema'`

- [ ] **Step 3: Implementar con Zod (ya está en el proyecto)**

```ts
// src/lib/ai/gemini/extraction-schema.ts
import { z } from "zod";

const itemSchema = z.object({
  description: z.string().min(1),
  quantity: z.number().positive(),
  unit_price: z.number().nonnegative(),
});

const extractionSchema = z.object({
  invoice_date: z.string().min(1),
  currency: z.enum(["ARS", "USD"]),
  supplier_name: z.string().nullable().optional(),
  items: z.array(itemSchema),
});

export type ExtractedItem = z.infer<typeof itemSchema>;
export type InvoiceExtraction = {
  invoice_date: string;
  currency: "ARS" | "USD";
  supplier_name: string | null;
  items: ExtractedItem[];
};

/** Parsea y valida el JSON que devuelve Gemini para una factura. Tira si no matchea el shape esperado. */
export function parseExtractionResponse(jsonText: string): InvoiceExtraction {
  const raw: unknown = JSON.parse(jsonText);
  const parsed = extractionSchema.parse(raw);
  return { ...parsed, supplier_name: parsed.supplier_name ?? null };
}
```

- [ ] **Step 4: Correr los tests y verificar que pasan**

Run: `npm run test -- extraction-schema`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/ai/gemini/extraction-schema.ts src/lib/ai/gemini/extraction-schema.test.ts
git commit -m "feat: parseo validado de la extracción de Gemini (TDD)"
```

---

### Task 4: Matching automático por nombre (TDD, función pura)

**Files:**
- Create: `src/lib/services/invoice-matching.ts`
- Test: `src/lib/services/invoice-matching.test.ts`

- [ ] **Step 1: Escribir los tests (deben fallar)**

```ts
// src/lib/services/invoice-matching.test.ts
import { describe, expect, it } from "vitest";
import { findBestArticleMatch } from "./invoice-matching";

const articles = [
  { id: "1", name: "Batería autoprogramable iPhone 12" },
  { id: "2", name: "Batería autoprogramable iPhone 13" },
  { id: "3", name: "Pantalla iPhone 12" },
];

describe("findBestArticleMatch", () => {
  it("encuentra el match exacto (insensible a mayúsculas)", () => {
    const result = findBestArticleMatch("batería autoprogramable iphone 12", articles);
    expect(result).toBe("1");
  });

  it("encuentra el match más parecido entre varios candidatos similares", () => {
    const result = findBestArticleMatch("Bateria autoprogramable iPhone 13 original", articles);
    expect(result).toBe("2");
  });

  it("devuelve null si no hay ningún candidato razonable", () => {
    const result = findBestArticleMatch("Cable Lightning 1 metro", articles);
    expect(result).toBeNull();
  });

  it("devuelve null con lista de artículos vacía", () => {
    const result = findBestArticleMatch("Cualquier cosa", []);
    expect(result).toBeNull();
  });
});
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `npm run test -- invoice-matching`
Expected: FAIL — `Cannot find module './invoice-matching'`

- [ ] **Step 3: Implementar (similitud por palabras compartidas)**

```ts
// src/lib/services/invoice-matching.ts
export type MatchableArticle = { id: string; name: string };

function normalize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // saca acentos
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** % de palabras de `query` que aparecen en `candidate` (0 a 1). */
function wordOverlap(queryWords: string[], candidateWords: string[]): number {
  if (queryWords.length === 0) return 0;
  const candidateSet = new Set(candidateWords);
  const matches = queryWords.filter((w) => candidateSet.has(w)).length;
  return matches / queryWords.length;
}

const MATCH_THRESHOLD = 0.6;

/** Busca el artículo cuyo nombre se parece más a la descripción extraída de la factura. Null si ningún candidato supera el umbral. */
export function findBestArticleMatch(
  description: string,
  articles: MatchableArticle[]
): string | null {
  const queryWords = normalize(description);
  let bestId: string | null = null;
  let bestScore = 0;

  for (const article of articles) {
    const score = wordOverlap(queryWords, normalize(article.name));
    if (score > bestScore) {
      bestScore = score;
      bestId = article.id;
    }
  }

  return bestScore >= MATCH_THRESHOLD ? bestId : null;
}
```

- [ ] **Step 4: Correr los tests y verificar que pasan**

Run: `npm run test -- invoice-matching`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add src/lib/services/invoice-matching.ts src/lib/services/invoice-matching.test.ts
git commit -m "feat: matching automático de ítems de factura por nombre (TDD)"
```

---

### Task 5: Cliente de Gemini + extracción

Sin test unitario (llamada de red real) — mismo criterio que
`lib/woocommerce/client.ts` y `lib/fx/get-rate.ts`.

**Files:**
- Create: `src/lib/ai/gemini/client.ts`
- Create: `src/lib/ai/gemini/extract-invoice.ts`

- [ ] **Step 1: Cliente de Gemini**

```ts
// src/lib/ai/gemini/client.ts
import "server-only";
import { GoogleGenAI } from "@google/genai";

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Falta GEMINI_API_KEY en las variables de entorno");
  return new GoogleGenAI({ apiKey });
}
```

- [ ] **Step 2: Extracción de la factura**

```ts
// src/lib/ai/gemini/extract-invoice.ts
import "server-only";
import { Type } from "@google/genai";
import { getGeminiClient } from "./client";
import { parseExtractionResponse, type InvoiceExtraction } from "./extraction-schema";

const MODEL = "gemini-2.5-flash";

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    invoice_date: { type: Type.STRING, description: "Fecha de la factura en formato YYYY-MM-DD" },
    currency: { type: Type.STRING, enum: ["ARS", "USD"] },
    supplier_name: { type: Type.STRING, nullable: true },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING },
          quantity: { type: Type.NUMBER },
          unit_price: { type: Type.NUMBER },
        },
        required: ["description", "quantity", "unit_price"],
      },
    },
  },
  required: ["invoice_date", "currency", "items"],
};

const PROMPT = `Sos un asistente que lee facturas y remitos de compra de un
taller de venta y reparación de iPhones y PCs en Argentina (repuestos como
baterías autoprogramables, pantallas, cables/cargadores, componentes de PC).
Extraé de la imagen o PDF adjunto: la fecha de la factura, la moneda
(ARS o USD — asumí ARS si no se indica lo contrario), el nombre del
proveedor si figura, y la lista de ítems comprados con su descripción,
cantidad y precio unitario. Si un precio o cantidad no es legible, hacé la
mejor estimación posible a partir del subtotal de la línea. Respondé
únicamente el JSON pedido.`;

/** Manda el archivo de la factura a Gemini y devuelve la extracción ya parseada. */
export async function extractInvoiceFromFile(
  fileBuffer: Buffer,
  mimeType: string
): Promise<{ extraction: InvoiceExtraction; rawResponse: string }> {
  const client = getGeminiClient();

  const response = await client.models.generateContent({
    model: MODEL,
    contents: [
      {
        role: "user",
        parts: [
          { text: PROMPT },
          { inlineData: { data: fileBuffer.toString("base64"), mimeType } },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  });

  const rawResponse = response.text ?? "";
  const extraction = parseExtractionResponse(rawResponse);
  return { extraction, rawResponse };
}
```

- [ ] **Step 3: Typecheck**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 4: Commit**

```bash
git add src/lib/ai/gemini/client.ts src/lib/ai/gemini/extract-invoice.ts
git commit -m "feat: cliente de Gemini y extracción de facturas"
```

---

### Task 6: Servicio de facturas (DB + Storage)

**Files:**
- Create: `src/lib/services/invoices.ts`

- [ ] **Step 1: Implementar**

```ts
// src/lib/services/invoices.ts
import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createArticle } from "@/lib/services/stock";
import { findBestArticleMatch } from "@/lib/services/invoice-matching";
import { extractInvoiceFromFile } from "@/lib/ai/gemini/extract-invoice";
import type { Invoice, InvoiceItem } from "@/lib/supabase/types";

export type InvoiceWithItems = Invoice & { items: InvoiceItem[] };

export async function listInvoices(): Promise<Invoice[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invoices")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as Invoice[];
}

export async function getInvoiceWithItems(id: string): Promise<InvoiceWithItems | null> {
  const supabase = await createClient();
  const { data: invoice, error } = await supabase
    .from("invoices")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!invoice) return null;

  const { data: items, error: itemsError } = await supabase
    .from("invoice_items")
    .select("*")
    .eq("invoice_id", id)
    .order("created_at", { ascending: true });
  if (itemsError) throw itemsError;

  return { ...(invoice as Invoice), items: items as InvoiceItem[] };
}

/** Sube el archivo y crea la factura en borrador, sin ítems todavía. */
export async function createDraftInvoice(file: File): Promise<Invoice> {
  const supabase = await createClient();

  const { data: invoice, error } = await supabase
    .from("invoices")
    .insert({ status: "draft", currency: "ARS" })
    .select("*")
    .single();
  if (error) throw error;

  const storagePath = `${invoice.id}/${Date.now()}-${file.name}`;
  const { error: uploadError } = await supabase.storage
    .from("invoices")
    .upload(storagePath, file, { upsert: true });
  if (uploadError) throw uploadError;

  const { data: updated, error: updateError } = await supabase
    .from("invoices")
    .update({ storage_path: storagePath })
    .eq("id", invoice.id)
    .select("*")
    .single();
  if (updateError) throw updateError;

  return updated as Invoice;
}

/** Corre (o reintenta) la extracción con Gemini sobre el archivo ya subido, y guarda los ítems detectados. */
export async function runExtraction(invoiceId: string): Promise<void> {
  const supabase = await createClient();

  const { data: invoice, error } = await supabase
    .from("invoices")
    .select("*")
    .eq("id", invoiceId)
    .single();
  if (error) throw error;
  if (!invoice.storage_path) throw new Error("La factura no tiene archivo subido");

  const { data: fileBlob, error: downloadError } = await supabase.storage
    .from("invoices")
    .download(invoice.storage_path);
  if (downloadError) throw downloadError;

  const fileBuffer = Buffer.from(await fileBlob.arrayBuffer());
  const mimeType = fileBlob.type || "application/octet-stream";

  const { extraction, rawResponse } = await extractInvoiceFromFile(fileBuffer, mimeType);

  const { data: activeArticles, error: articlesError } = await supabase
    .from("articles")
    .select("id, name")
    .eq("is_active", true);
  if (articlesError) throw articlesError;

  // Limpia ítems de un intento anterior (p.ej. al reintentar extracción).
  await supabase.from("invoice_items").delete().eq("invoice_id", invoiceId);

  const itemsToInsert = extraction.items.map((item) => {
    const matchedArticleId = findBestArticleMatch(item.description, activeArticles ?? []);
    return {
      invoice_id: invoiceId,
      article_id: matchedArticleId,
      raw_description: item.description,
      quantity: item.quantity,
      unit_price: item.unit_price,
      match_status: matchedArticleId ? ("linked" as const) : ("new" as const),
    };
  });

  if (itemsToInsert.length > 0) {
    const { error: insertError } = await supabase.from("invoice_items").insert(itemsToInsert);
    if (insertError) throw insertError;
  }

  const { error: updateError } = await supabase
    .from("invoices")
    .update({
      invoice_date: extraction.invoice_date,
      currency: extraction.currency,
      supplier_name: extraction.supplier_name,
      ocr_raw: JSON.parse(rawResponse),
    })
    .eq("id", invoiceId);
  if (updateError) throw updateError;
}

export async function updateInvoice(
  id: string,
  input: { invoice_date: string; currency: "ARS" | "USD"; exchange_rate: number; supplier_name: string | null }
) {
  const supabase = await createClient();
  const { error } = await supabase.from("invoices").update(input).eq("id", id);
  if (error) throw error;
}

export async function updateInvoiceItem(
  id: string,
  input: {
    raw_description: string;
    quantity: number;
    unit_price: number;
    match_status: "new" | "linked" | "ignored";
    article_id: string | null;
  }
) {
  const supabase = await createClient();
  const { error } = await supabase.from("invoice_items").update(input).eq("id", id);
  if (error) throw error;
}

/**
 * Confirma la factura: crea un artículo por cada ítem 'new' (no ignorado),
 * y llama a la función atómica fn_confirm_invoice (ya creada en Fase 1) para
 * generar los stock_movements de todos los ítems 'linked' y marcar la
 * factura como confirmada.
 */
export async function confirmInvoice(invoiceId: string): Promise<void> {
  const supabase = await createClient();

  const { data: items, error } = await supabase
    .from("invoice_items")
    .select("*")
    .eq("invoice_id", invoiceId)
    .eq("match_status", "new");
  if (error) throw error;

  for (const item of (items as InvoiceItem[]) ?? []) {
    const article = await createArticle({ name: item.raw_description });
    const { error: linkError } = await supabase
      .from("invoice_items")
      .update({ article_id: article.id, match_status: "linked" })
      .eq("id", item.id);
    if (linkError) throw linkError;
  }

  const { error: confirmError } = await supabase.rpc("fn_confirm_invoice", {
    p_invoice_id: invoiceId,
  });
  if (confirmError) throw confirmError;
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/lib/services/invoices.ts
git commit -m "feat: servicio de facturas (subida, extracción, confirmación)"
```

---

### Task 7: Server Actions

**Files:**
- Create: `src/app/(app)/facturas/actions.ts`

- [ ] **Step 1: Implementar**

```ts
// src/app/(app)/facturas/actions.ts
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  confirmInvoice,
  createDraftInvoice,
  runExtraction,
  updateInvoice,
  updateInvoiceItem,
} from "@/lib/services/invoices";

export async function uploadInvoiceAction(formData: FormData) {
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) throw new Error("Subí un archivo");

  const invoice = await createDraftInvoice(file);
  await runExtraction(invoice.id).catch(() => {
    // El error queda implícito en que la factura sigue sin invoice_date/items;
    // la página de revisión ofrece "Reintentar extracción".
  });

  revalidatePath("/facturas");
  redirect(`/facturas/${invoice.id}`);
}

export async function retryExtractionAction(invoiceId: string) {
  await runExtraction(invoiceId);
  revalidatePath(`/facturas/${invoiceId}`);
}

export async function updateInvoiceAction(invoiceId: string, formData: FormData) {
  await updateInvoice(invoiceId, {
    invoice_date: String(formData.get("invoice_date")),
    currency: formData.get("currency") as "ARS" | "USD",
    exchange_rate: Number(formData.get("exchange_rate") || 1),
    supplier_name: (formData.get("supplier_name") as string) || null,
  });
  revalidatePath(`/facturas/${invoiceId}`);
}

export async function updateInvoiceItemAction(
  invoiceId: string,
  itemId: string,
  formData: FormData
) {
  const matchStatus = formData.get("match_status") as "new" | "linked" | "ignored";
  await updateInvoiceItem(itemId, {
    raw_description: String(formData.get("raw_description")),
    quantity: Number(formData.get("quantity")),
    unit_price: Number(formData.get("unit_price")),
    match_status: matchStatus,
    article_id: matchStatus === "linked" ? (formData.get("article_id") as string) : null,
  });
  revalidatePath(`/facturas/${invoiceId}`);
}

export async function confirmInvoiceAction(invoiceId: string) {
  await confirmInvoice(invoiceId);
  revalidatePath(`/facturas/${invoiceId}`);
  revalidatePath("/facturas");
  revalidatePath("/stock");
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/app/\(app\)/facturas/actions.ts
git commit -m "feat: server actions del módulo de facturas"
```

---

### Task 8: Página de subida (`/facturas/nueva`)

**Files:**
- Create: `src/app/(app)/facturas/nueva/page.tsx`

- [ ] **Step 1: Implementar**

```tsx
// src/app/(app)/facturas/nueva/page.tsx
import { uploadInvoiceAction } from "../actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function NuevaFacturaPage() {
  return (
    <div className="mx-auto max-w-lg">
      <Card>
        <CardHeader>
          <CardTitle>Nueva factura</CardTitle>
          <p className="text-sm text-muted-foreground">
            Sacale una foto a la factura/remito, o subí el PDF que te mandó el proveedor.
          </p>
        </CardHeader>
        <CardContent>
          <form action={uploadInvoiceAction} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="file">Archivo</Label>
              <input
                id="file"
                name="file"
                type="file"
                accept="image/*,application/pdf"
                capture="environment"
                required
                className="block w-full text-sm"
              />
            </div>
            <Button type="submit" className="w-full">
              Subir y extraer con IA
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 2: Typecheck y lint**

Run: `npx tsc --noEmit && npx eslint .`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/app/\(app\)/facturas/nueva/page.tsx
git commit -m "feat: página de subida de facturas"
```

---

### Task 9: Página de listado (`/facturas`)

**Files:**
- Create: `src/app/(app)/facturas/page.tsx`

- [ ] **Step 1: Implementar**

```tsx
// src/app/(app)/facturas/page.tsx
import Link from "next/link";
import { listInvoices } from "@/lib/services/invoices";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function FacturasPage() {
  const invoices = await listInvoices();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Facturas</h1>
        <Button asChild>
          <Link href="/facturas/nueva">+ Nueva factura</Link>
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Proveedor</TableHead>
                <TableHead>Estado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} className="py-10 text-center text-muted-foreground">
                    No hay facturas todavía.
                  </TableCell>
                </TableRow>
              )}
              {invoices.map((invoice) => (
                <TableRow key={invoice.id}>
                  <TableCell>
                    <Link href={`/facturas/${invoice.id}`} className="hover:underline">
                      {new Date(invoice.invoice_date).toLocaleDateString("es-AR")}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {invoice.supplier_name ?? "—"}
                  </TableCell>
                  <TableCell>
                    <Badge variant={invoice.status === "confirmed" ? "default" : "secondary"}>
                      {invoice.status === "confirmed" ? "Confirmada" : "Borrador"}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 2: Typecheck y lint**

Run: `npx tsc --noEmit && npx eslint .`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/app/\(app\)/facturas/page.tsx
git commit -m "feat: listado de facturas"
```

---

### Task 10: Página de revisión y confirmación (`/facturas/[id]`)

**Files:**
- Create: `src/components/facturas/invoice-item-row.tsx`
- Create: `src/app/(app)/facturas/[id]/page.tsx`

- [ ] **Step 1: Componente de fila editable**

```tsx
// src/components/facturas/invoice-item-row.tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableCell, TableRow } from "@/components/ui/table";
import { updateInvoiceItemAction } from "@/app/(app)/facturas/actions";
import type { Article, InvoiceItem } from "@/lib/supabase/types";

export function InvoiceItemRow({
  invoiceId,
  item,
  articles,
  disabled,
}: {
  invoiceId: string;
  item: InvoiceItem;
  articles: Pick<Article, "id" | "name">[];
  disabled: boolean;
}) {
  const [matchStatus, setMatchStatus] = useState(item.match_status);
  const [pending, setPending] = useState(false);

  return (
    <TableRow>
      <TableCell colSpan={5} className="p-0">
        <form
          action={async (formData) => {
            setPending(true);
            await updateInvoiceItemAction(invoiceId, item.id, formData);
            setPending(false);
          }}
          className="grid grid-cols-[2fr_1fr_1fr_2fr_auto] items-center gap-2 p-2"
        >
          <Input name="raw_description" defaultValue={item.raw_description} disabled={disabled} />
          <Input
            name="quantity"
            type="number"
            step="0.01"
            defaultValue={item.quantity}
            disabled={disabled}
          />
          <Input
            name="unit_price"
            type="number"
            step="0.01"
            defaultValue={item.unit_price}
            disabled={disabled}
          />
          <select
            name="match_status"
            value={matchStatus}
            onChange={(e) => setMatchStatus(e.target.value as InvoiceItem["match_status"])}
            disabled={disabled}
            className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
          >
            <option value="new">Crear artículo nuevo</option>
            <option value="linked">Vincular a existente</option>
            <option value="ignored">Ignorar</option>
          </select>
          {matchStatus === "linked" && (
            <select
              name="article_id"
              defaultValue={item.article_id ?? ""}
              disabled={disabled}
              className="col-span-4 h-9 rounded-md border border-input bg-transparent px-2 text-sm"
            >
              <option value="">Elegir artículo...</option>
              {articles.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          )}
          {!disabled && (
            <Button type="submit" size="sm" variant="outline" disabled={pending}>
              Guardar
            </Button>
          )}
        </form>
      </TableCell>
    </TableRow>
  );
}
```

- [ ] **Step 2: Página de revisión**

```tsx
// src/app/(app)/facturas/[id]/page.tsx
import { notFound } from "next/navigation";
import { getInvoiceWithItems } from "@/lib/services/invoices";
import { listArticles } from "@/lib/services/stock";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableHeader, TableRow, TableHead } from "@/components/ui/table";
import { InvoiceItemRow } from "@/components/facturas/invoice-item-row";
import {
  confirmInvoiceAction,
  retryExtractionAction,
  updateInvoiceAction,
} from "../actions";

export default async function FacturaDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const invoice = await getInvoiceWithItems(id);
  if (!invoice) notFound();

  const articles = await listArticles();
  const isConfirmed = invoice.status === "confirmed";
  const hasItems = invoice.items.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Factura</h1>
        <Badge variant={isConfirmed ? "default" : "secondary"}>
          {isConfirmed ? "Confirmada" : "Borrador"}
        </Badge>
      </div>

      {!hasItems && !isConfirmed && (
        <Card>
          <CardContent className="flex items-center justify-between pt-6">
            <p className="text-sm text-destructive">
              No se pudieron extraer ítems de este archivo todavía.
            </p>
            <form action={retryExtractionAction.bind(null, invoice.id)}>
              <Button type="submit" variant="outline">
                Reintentar extracción
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Datos de la factura</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            action={updateInvoiceAction.bind(null, invoice.id)}
            className="grid grid-cols-2 gap-4 sm:grid-cols-4"
          >
            <div className="space-y-2">
              <Label htmlFor="invoice_date">Fecha</Label>
              <Input
                id="invoice_date"
                name="invoice_date"
                type="date"
                defaultValue={invoice.invoice_date}
                disabled={isConfirmed}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="currency">Moneda</Label>
              <select
                id="currency"
                name="currency"
                defaultValue={invoice.currency}
                disabled={isConfirmed}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
              >
                <option value="ARS">ARS</option>
                <option value="USD">USD</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="exchange_rate">Cotización</Label>
              <Input
                id="exchange_rate"
                name="exchange_rate"
                type="number"
                step="0.01"
                defaultValue={invoice.exchange_rate}
                disabled={isConfirmed}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="supplier_name">Proveedor (opcional)</Label>
              <Input
                id="supplier_name"
                name="supplier_name"
                defaultValue={invoice.supplier_name ?? ""}
                disabled={isConfirmed}
              />
            </div>
            {!isConfirmed && (
              <Button type="submit" variant="outline" className="col-span-2 sm:col-span-4">
                Guardar datos de factura
              </Button>
            )}
          </form>
        </CardContent>
      </Card>

      {hasItems && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ítems detectados</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Descripción</TableHead>
                  <TableHead>Cantidad</TableHead>
                  <TableHead>Precio unit.</TableHead>
                  <TableHead>Acción</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoice.items.map((item) => (
                  <InvoiceItemRow
                    key={item.id}
                    invoiceId={invoice.id}
                    item={item}
                    articles={articles}
                    disabled={isConfirmed}
                  />
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {hasItems && !isConfirmed && (
        <form action={confirmInvoiceAction.bind(null, invoice.id)}>
          <Button type="submit" size="lg">
            Confirmar factura
          </Button>
        </form>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Typecheck y lint**

Run: `npx tsc --noEmit && npx eslint .`
Expected: sin errores.

- [ ] **Step 4: Commit**

```bash
git add src/components/facturas/invoice-item-row.tsx src/app/\(app\)/facturas/\[id\]/page.tsx
git commit -m "feat: página de revisión y confirmación de facturas"
```

---

### Task 11: Nav + build completo

**Files:**
- Modify: `src/app/(app)/layout.tsx`

- [ ] **Step 1: Agregar el link al nav**

En `src/app/(app)/layout.tsx`, reemplazar:

```ts
const NAV_ITEMS = [
  { href: "/stock", label: "Stock" },
  { href: "/trabajos", label: "Trabajos" },
  { href: "/finanzas", label: "Finanzas" },
  { href: "/recomendaciones", label: "Recomendaciones" },
];
```

por:

```ts
const NAV_ITEMS = [
  { href: "/stock", label: "Stock" },
  { href: "/facturas", label: "Facturas" },
  { href: "/trabajos", label: "Trabajos" },
  { href: "/finanzas", label: "Finanzas" },
  { href: "/recomendaciones", label: "Recomendaciones" },
];
```

- [ ] **Step 2: Build completo**

Run: `npm run test && npx tsc --noEmit && npx eslint . && npm run build`
Expected: todo en verde, sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/app/\(app\)/layout.tsx
git commit -m "feat: agregar Facturas a la navegación"
```

---

### Task 12: Variable de entorno + prueba manual

**Files:**
- `.env.local` (no se versiona; `GEMINI_API_KEY` ya está documentada en `.env.example` desde el diseño original)

- [ ] **Step 1: Cargar la API key real**

Generarla en https://aistudio.google.com/apikey y completar
`GEMINI_API_KEY` en `.env.local`.

- [ ] **Step 2: Probar manualmente**

Con `npm run dev` corriendo: sacarle una foto (o subir una imagen) a una
factura real o de prueba desde `/facturas/nueva`. Verificar:
- Redirige a `/facturas/{id}` y, si la extracción funcionó, aparecen los
  ítems detectados con fecha/moneda/proveedor cargados.
- Si no hay match automático, el ítem queda en "Crear artículo nuevo" con
  la descripción precargada.
- Editar un ítem (cantidad/precio) y guardarlo persiste el cambio.
- Al confirmar, los artículos nuevos se crean, el stock de los artículos
  vinculados sube (verificable en `/stock`), y la factura pasa a
  "Confirmada" (ya no editable).

- [ ] **Step 3:** Si `GEMINI_API_KEY` falta o la extracción falla por
cualquier motivo, la factura debe quedar en `/facturas/{id}` sin ítems y
con el botón "Reintentar extracción" visible — confirmarlo probando con
una key inválida temporalmente.

---

## Spec coverage

- Storage privado + flujo de subida (§2, §4.1): Tasks 1, 8.
- Extracción con Gemini + `responseSchema` + prompt de contexto (§4.2, §6): Tasks 3, 5.
- Matching automático por nombre (§4.3): Task 4.
- Pantalla de revisión editable con las 3 acciones por ítem + datos de
  factura editables (§4.4): Task 10.
- Confirmación atómica reusando `fn_confirm_invoice` (§4.5): Task 6.
- Manejo de errores / reintento de extracción / factura confirmada
  read-only (§5): Tasks 7, 10, 12.
- Listado de facturas con badge de estado (§7): Task 9.
- Variables de entorno (§8): Task 12.
- Fuera de alcance (§9): no se implementa vínculo a `suppliers`, edición
  post-confirmación, ni subida en lote — correcto.
