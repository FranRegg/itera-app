# Carga diaria de trabajos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cargar un trabajo terminado en un solo paso (`/trabajos/nuevo`), descontando del stock los repuestos usados, y poder verlo y borrarlo (devolviendo el stock).

**Architecture:** El cálculo de montos y la validación son funciones puras en `src/lib/jobs/` (testeadas con vitest y usadas tanto en el formulario como en la server action). Guardar y borrar son funciones Postgres atómicas (`fn_create_job`, `fn_delete_job`) llamadas por RPC desde `src/lib/services/jobs.ts`. El stock se mueve con `stock_movements` (`job_consumption` / `return`); el trigger existente actualiza `stock_actual`.

**Tech Stack:** Next.js 16 (App Router, server actions), React 19, Supabase (Postgres + RLS), Tailwind + shadcn/ui, vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-carga-diaria-trabajos-design.md`

**Notas para quien implemente:**
- Las migraciones las aplica **el usuario** a mano en el SQL Editor de Supabase (no hay Supabase CLI ni service key). Después de la Task 1 hay que pedírselo y esperar su confirmación antes de probar en la app (Task 10).
- vitest **no** resuelve el alias `@/` en imports de valor: dentro de `src/lib/jobs/` importar con rutas relativas (`./job-totals`). `import type` desde `@/...` sí funciona (se borra al compilar).
- Comandos de verificación: `npx vitest run`, `npx tsc --noEmit`, `npx eslint src`.
- Commits terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Rama: `carga-diaria-trabajos` (ya creada, con el spec commiteado).

## Mapa de archivos

| Archivo | Acción | Responsabilidad |
|---|---|---|
| `supabase/migrations/0006_trabajos_carga_diaria.sql` | Crear | Columnas de costo en `job_parts`, tabla `job_costs`, `fn_create_job`, `fn_delete_job` |
| `src/lib/supabase/types.ts` | Modificar | Tipos `JobPart`, `JobCost` |
| `src/lib/jobs/job-totals.ts` (+ `.test.ts`) | Crear | Insumos / mano de obra / falta dólar |
| `src/lib/jobs/job-input.ts` (+ `.test.ts`) | Crear | Validación del formulario → payload para la RPC |
| `src/lib/services/jobs.ts` | Modificar | `createJob`, `getJob`, `deleteJob` |
| `src/app/(app)/trabajos/actions.ts` | Crear | `createJobAction`, `deleteJobAction` |
| `src/lib/blur-on-wheel.ts` | Crear | Helper compartido (sale de la página del importador) |
| `src/app/(app)/importar-excel/page.tsx` | Modificar | Usar el helper compartido |
| `src/components/jobs/new-job-form.tsx` | Crear | Formulario cliente |
| `src/app/(app)/trabajos/nuevo/page.tsx` | Crear | Carga datos y renderiza el formulario |
| `src/components/jobs/delete-job-dialog.tsx` | Crear | Confirmación de borrado |
| `src/app/(app)/trabajos/[id]/page.tsx` | Crear | Detalle del trabajo |
| `src/app/(app)/trabajos/page.tsx` | Modificar | Botón "Nuevo trabajo" + link al detalle |

---

### Task 1: Migración y tipos

**Files:**
- Create: `supabase/migrations/0006_trabajos_carga_diaria.sql`
- Modify: `src/lib/supabase/types.ts` (después del tipo `Job`, al final del archivo o donde termina `Job`)

- [ ] **Step 1: Escribir la migración**

```sql
-- Carga diaria de trabajos: costo de cada repuesto al momento de guardar,
-- costos externos (tercerizados / compras del día) y funciones atómicas
-- para crear y borrar un trabajo moviendo el stock.

alter table public.job_parts
  add column unit_cost numeric,
  add column unit_cost_currency text check (unit_cost_currency in ('ARS', 'USD'));

create table public.job_costs (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  description text not null,
  amount numeric not null, -- ARS
  created_at timestamptz not null default now()
);

create index job_costs_job_idx on public.job_costs (job_id);

alter table public.job_costs enable row level security;
create policy "authenticated_full_access" on public.job_costs
  for all to authenticated using (true) with check (true);

-- Crea el trabajo, sus repuestos (con su consumo de stock) y sus costos
-- externos. Todo o nada. Los montos vienen calculados desde la app.
create function public.fn_create_job(p_job jsonb, p_parts jsonb, p_costs jsonb)
returns uuid
language plpgsql
security invoker
as $$
declare
  v_job_id uuid;
  v_part jsonb;
  v_cost jsonb;
  v_date date := (p_job ->> 'job_date')::date;
  v_description text := p_job ->> 'description';
begin
  insert into public.jobs (
    job_date, description, client_name, city, notes,
    dolar_compra_rate, dolar_venta_rate,
    total_charged, labor_price, historical_materials_cost,
    currency, status
  ) values (
    v_date,
    v_description,
    p_job ->> 'client_name',
    p_job ->> 'city',
    p_job ->> 'notes',
    (p_job ->> 'dolar_compra_rate')::numeric,
    (p_job ->> 'dolar_venta_rate')::numeric,
    (p_job ->> 'total_charged')::numeric,
    (p_job ->> 'labor_price')::numeric,
    (p_job ->> 'historical_materials_cost')::numeric,
    'ARS',
    'delivered'
  )
  returning id into v_job_id;

  for v_part in select * from jsonb_array_elements(coalesce(p_parts, '[]'::jsonb)) loop
    insert into public.job_parts (job_id, article_id, quantity, unit_cost, unit_cost_currency, unit_cost_usd)
    values (
      v_job_id,
      (v_part ->> 'article_id')::uuid,
      (v_part ->> 'quantity')::numeric,
      (v_part ->> 'unit_cost')::numeric,
      v_part ->> 'unit_cost_currency',
      (v_part ->> 'unit_cost_usd')::numeric
    );

    insert into public.stock_movements (article_id, type, quantity_delta, movement_date, job_id, note)
    values (
      (v_part ->> 'article_id')::uuid,
      'job_consumption',
      -((v_part ->> 'quantity')::numeric),
      v_date,
      v_job_id,
      'Trabajo: ' || v_description
    );
  end loop;

  for v_cost in select * from jsonb_array_elements(coalesce(p_costs, '[]'::jsonb)) loop
    insert into public.job_costs (job_id, description, amount)
    values (v_job_id, v_cost ->> 'description', (v_cost ->> 'amount')::numeric);
  end loop;

  return v_job_id;
end;
$$;

-- Borra un trabajo devolviendo al stock sus repuestos (movimiento 'return',
-- así el historial del artículo cierra). job_parts y job_costs caen en
-- cascada; los consumos quedan con job_id = null por su FK.
create function public.fn_delete_job(p_job_id uuid)
returns void
language plpgsql
security invoker
as $$
declare
  v_description text;
begin
  select description into v_description from public.jobs where id = p_job_id;
  if not found then
    raise exception 'Trabajo no encontrado';
  end if;

  insert into public.stock_movements (article_id, type, quantity_delta, movement_date, note)
  select article_id, 'return', quantity, current_date,
         'Devolución por trabajo borrado: ' || coalesce(v_description, '')
  from public.job_parts
  where job_id = p_job_id;

  delete from public.jobs where id = p_job_id;
end;
$$;
```

- [ ] **Step 2: Agregar los tipos**

En `src/lib/supabase/types.ts`, justo después del cierre de `export type Job = { ... };`:

```ts
export type JobPart = {
  id: string;
  job_id: string;
  article_id: string;
  quantity: number;
  unit_cost: number | null;
  unit_cost_currency: Currency | null;
  unit_cost_usd: number | null;
  created_at: string;
};

export type JobCost = {
  id: string;
  job_id: string;
  description: string;
  amount: number;
  created_at: string;
};
```

- [ ] **Step 3: Verificar tipos**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/0006_trabajos_carga_diaria.sql src/lib/supabase/types.ts
git commit -m "feat: migración de carga diaria de trabajos (job_costs y funciones atómicas)"
```

- [ ] **Step 5: Pedirle al usuario que aplique la migración**

Pasarle el contenido de `0006_trabajos_carga_diaria.sql` para correr en el SQL Editor de Supabase. Es un archivo de varias sentencias sin `begin/commit` explícito, así que no tiene el problema de la tabla temporal. No bloquea las Tasks 2–9 (código), pero sí la Task 10.

---

### Task 2: Cálculo de montos (`job-totals`)

**Files:**
- Create: `src/lib/jobs/job-totals.ts`
- Test: `src/lib/jobs/job-totals.test.ts`

- [ ] **Step 1: Escribir los tests**

```ts
import { describe, expect, it } from "vitest";
import { computeJobTotals, partLineArs } from "./job-totals";

describe("partLineArs", () => {
  it("multiplica cantidad por costo en pesos", () => {
    expect(partLineArs({ quantity: 2, unitCost: 1500, unitCostCurrency: "ARS" }, null)).toBe(3000);
  });

  it("convierte un costo en USD con el dólar venta", () => {
    expect(partLineArs({ quantity: 1, unitCost: 20, unitCostCurrency: "USD" }, 1200)).toBe(24000);
  });

  it("sin dólar venta un costo en USD no se puede convertir", () => {
    expect(partLineArs({ quantity: 1, unitCost: 20, unitCostCurrency: "USD" }, null)).toBeNull();
  });

  it("un repuesto sin costo cargado cuenta 0", () => {
    expect(partLineArs({ quantity: 3, unitCost: null, unitCostCurrency: "USD" }, null)).toBe(0);
  });
});

describe("computeJobTotals", () => {
  it("insumos = repuestos + costos externos; mano de obra = total - insumos", () => {
    const totals = computeJobTotals({
      parts: [{ quantity: 2, unitCost: 1000, unitCostCurrency: "ARS" }],
      costs: [{ amount: 500 }],
      dolarVenta: null,
      total: 10000,
      manualLabor: null,
    });
    expect(totals).toEqual({ insumos: 2500, manoDeObra: 7500, faltaDolar: false });
  });

  it("convierte los repuestos en USD con el dólar venta", () => {
    const totals = computeJobTotals({
      parts: [{ quantity: 1, unitCost: 20, unitCostCurrency: "USD" }],
      costs: [],
      dolarVenta: 1200,
      total: 50000,
      manualLabor: null,
    });
    expect(totals).toEqual({ insumos: 24000, manoDeObra: 26000, faltaDolar: false });
  });

  it("marca faltaDolar si hay un costo en USD sin dólar venta", () => {
    const totals = computeJobTotals({
      parts: [{ quantity: 1, unitCost: 20, unitCostCurrency: "USD" }],
      costs: [{ amount: 1000 }],
      dolarVenta: null,
      total: 5000,
      manualLabor: null,
    });
    expect(totals.faltaDolar).toBe(true);
    expect(totals.insumos).toBe(1000);
  });

  it("un trabajo a pérdida da mano de obra negativa", () => {
    const totals = computeJobTotals({
      parts: [],
      costs: [{ amount: 120000 }],
      dolarVenta: null,
      total: 0,
      manualLabor: null,
    });
    expect(totals.manoDeObra).toBe(-120000);
  });

  it("la mano de obra cargada a mano reemplaza al cálculo", () => {
    const totals = computeJobTotals({
      parts: [],
      costs: [{ amount: 120000 }],
      dolarVenta: null,
      total: 0,
      manualLabor: 0,
    });
    expect(totals.manoDeObra).toBe(0);
    expect(totals.insumos).toBe(120000);
  });

  it("sin total todavía, la mano de obra es menos los insumos", () => {
    const totals = computeJobTotals({
      parts: [],
      costs: [{ amount: 300 }],
      dolarVenta: null,
      total: null,
      manualLabor: null,
    });
    expect(totals.manoDeObra).toBe(-300);
  });
});
```

- [ ] **Step 2: Correr y ver que fallen**

Run: `npx vitest run src/lib/jobs/job-totals.test.ts`
Expected: FAIL — `Cannot find module './job-totals'`.

- [ ] **Step 3: Implementar**

```ts
import type { Currency } from "@/lib/supabase/types";

export type PartCostLine = {
  quantity: number;
  unitCost: number | null;
  unitCostCurrency: Currency;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Costo en pesos de una línea de repuesto. Un repuesto sin costo cargado
 * cuenta 0; uno en USD se convierte con el dólar venta, y si no hay dólar
 * venta devuelve null (no se puede convertir).
 */
export function partLineArs(line: PartCostLine, dolarVenta: number | null): number | null {
  if (line.unitCost === null) return 0;
  const subtotal = line.quantity * line.unitCost;
  if (line.unitCostCurrency === "ARS") return subtotal;
  if (!dolarVenta || dolarVenta <= 0) return null;
  return subtotal * dolarVenta;
}

/**
 * Montos de un trabajo, como en el Excel: insumos = repuestos de stock +
 * costos externos; mano de obra = total cobrado − insumos, salvo que se haya
 * cargado a mano.
 */
export function computeJobTotals(input: {
  parts: PartCostLine[];
  costs: { amount: number | null }[];
  dolarVenta: number | null;
  total: number | null;
  manualLabor: number | null;
}): { insumos: number; manoDeObra: number; faltaDolar: boolean } {
  let insumos = 0;
  let faltaDolar = false;

  for (const part of input.parts) {
    const ars = partLineArs(part, input.dolarVenta);
    if (ars === null) faltaDolar = true;
    else insumos += ars;
  }
  for (const cost of input.costs) insumos += cost.amount ?? 0;

  insumos = round2(insumos);
  const manoDeObra = input.manualLabor ?? round2((input.total ?? 0) - insumos);
  return { insumos, manoDeObra, faltaDolar };
}
```

- [ ] **Step 4: Correr y ver que pasen**

Run: `npx vitest run src/lib/jobs/job-totals.test.ts`
Expected: PASS (10 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/jobs/job-totals.ts src/lib/jobs/job-totals.test.ts
git commit -m "feat: cálculo de insumos y mano de obra de un trabajo"
```

---

### Task 3: Validación del formulario (`job-input`)

**Files:**
- Create: `src/lib/jobs/job-input.ts`
- Test: `src/lib/jobs/job-input.test.ts`

- [ ] **Step 1: Escribir los tests**

```ts
import { describe, expect, it } from "vitest";
import { validateJobInput, type JobFormInput } from "./job-input";

const base: JobFormInput = {
  jobDate: "2026-12-02",
  description: "Cambio de módulo iPhone 13",
  clientName: "",
  city: "",
  notes: "",
  dolarCompra: null,
  dolarVenta: null,
  total: 50000,
  manualLabor: null,
  parts: [],
  costs: [],
};

describe("validateJobInput", () => {
  it("un trabajo mínimo es válido y arma el payload", () => {
    const result = validateJobInput(base);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.job).toEqual({
      job_date: "2026-12-02",
      description: "Cambio de módulo iPhone 13",
      client_name: null,
      city: null,
      notes: null,
      dolar_compra_rate: null,
      dolar_venta_rate: null,
      total_charged: 50000,
      labor_price: 50000,
      historical_materials_cost: 0,
    });
    expect(result.payload.parts).toEqual([]);
    expect(result.payload.costs).toEqual([]);
  });

  it("recorta los textos", () => {
    const result = validateJobInput({ ...base, description: "  Pantalla  ", clientName: " Ana ", city: " Rosario " });
    expect(result.ok && result.payload.job).toMatchObject({
      description: "Pantalla",
      client_name: "Ana",
      city: "Rosario",
    });
  });

  it("exige descripción, fecha y total", () => {
    const result = validateJobInput({ ...base, description: " ", jobDate: "", total: null });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      "La fecha es obligatoria.",
      "Describí el trabajo.",
      "Cargá el total cobrado.",
    ]);
  });

  it("rechaza repuestos sin artículo o con cantidad 0", () => {
    const result = validateJobInput({
      ...base,
      parts: [{ articleId: "", quantity: 0, unitCost: 100, unitCostCurrency: "ARS" }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      "Repuesto 1: elegí un artículo.",
      "Repuesto 1: la cantidad tiene que ser mayor a 0.",
    ]);
  });

  it("rechaza costos externos sin concepto o sin monto", () => {
    const result = validateJobInput({ ...base, costs: [{ description: " ", amount: null }] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      "Costo externo 1: falta el concepto.",
      "Costo externo 1: cargá el monto.",
    ]);
  });

  it("exige dólar venta si hay costos en USD", () => {
    const result = validateJobInput({
      ...base,
      parts: [{ articleId: "a1", quantity: 1, unitCost: 20, unitCostCurrency: "USD" }],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual(["Cargá el dólar venta para convertir los costos en USD."]);
  });

  it("calcula insumos, mano de obra y costo en USD de cada repuesto", () => {
    const result = validateJobInput({
      ...base,
      dolarVenta: 1200,
      total: 60000,
      parts: [
        { articleId: "a1", quantity: 1, unitCost: 20, unitCostCurrency: "USD" },
        { articleId: "a2", quantity: 2, unitCost: 6000, unitCostCurrency: "ARS" },
      ],
      costs: [{ description: " Tercerizado: placa ", amount: 10000 }],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.job.historical_materials_cost).toBe(46000);
    expect(result.payload.job.labor_price).toBe(14000);
    expect(result.payload.parts).toEqual([
      { article_id: "a1", quantity: 1, unit_cost: 20, unit_cost_currency: "USD", unit_cost_usd: 20 },
      { article_id: "a2", quantity: 2, unit_cost: 6000, unit_cost_currency: "ARS", unit_cost_usd: 5 },
    ]);
    expect(result.payload.costs).toEqual([{ description: "Tercerizado: placa", amount: 10000 }]);
  });

  it("sin dólar venta, un repuesto en pesos queda sin costo en USD", () => {
    const result = validateJobInput({
      ...base,
      parts: [{ articleId: "a2", quantity: 1, unitCost: 6000, unitCostCurrency: "ARS" }],
    });
    expect(result.ok && result.payload.parts[0].unit_cost_usd).toBeNull();
  });
});
```

- [ ] **Step 2: Correr y ver que fallen**

Run: `npx vitest run src/lib/jobs/job-input.test.ts`
Expected: FAIL — `Cannot find module './job-input'`.

- [ ] **Step 3: Implementar**

```ts
import type { Currency } from "@/lib/supabase/types";
import { computeJobTotals } from "./job-totals";

export type JobPartInput = {
  articleId: string;
  quantity: number;
  unitCost: number | null;
  unitCostCurrency: Currency;
};

export type JobCostInput = { description: string; amount: number | null };

/** Lo que manda el formulario de "Nuevo trabajo". */
export type JobFormInput = {
  jobDate: string;
  description: string;
  clientName: string;
  city: string;
  notes: string;
  dolarCompra: number | null;
  dolarVenta: number | null;
  total: number | null;
  manualLabor: number | null;
  parts: JobPartInput[];
  costs: JobCostInput[];
};

/** Argumentos de fn_create_job (claves = columnas de la base). */
export type JobPayload = {
  job: {
    job_date: string;
    description: string;
    client_name: string | null;
    city: string | null;
    notes: string | null;
    dolar_compra_rate: number | null;
    dolar_venta_rate: number | null;
    total_charged: number;
    labor_price: number;
    historical_materials_cost: number;
  };
  parts: {
    article_id: string;
    quantity: number;
    unit_cost: number | null;
    unit_cost_currency: Currency;
    unit_cost_usd: number | null;
  }[];
  costs: { description: string; amount: number }[];
};

export type JobValidation = { ok: true; payload: JobPayload } | { ok: false; errors: string[] };

function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function isNonNegative(n: number | null): n is number {
  return n !== null && Number.isFinite(n) && n >= 0;
}

function unitCostUsd(part: JobPartInput, dolarVenta: number | null): number | null {
  if (part.unitCost === null) return null;
  if (part.unitCostCurrency === "USD") return part.unitCost;
  if (!dolarVenta || dolarVenta <= 0) return null;
  return Math.round((part.unitCost / dolarVenta) * 10000) / 10000;
}

/**
 * Valida el formulario y arma el payload de fn_create_job. Se usa en el
 * cliente (mensajes inmediatos) y otra vez en la server action.
 */
export function validateJobInput(input: JobFormInput): JobValidation {
  const errors: string[] = [];

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.jobDate)) errors.push("La fecha es obligatoria.");
  const description = input.description.trim();
  if (!description) errors.push("Describí el trabajo.");
  if (!isNonNegative(input.total)) errors.push("Cargá el total cobrado.");

  for (const rate of [input.dolarCompra, input.dolarVenta]) {
    if (rate !== null && !(Number.isFinite(rate) && rate > 0)) {
      errors.push("La cotización del dólar tiene que ser mayor a 0.");
      break;
    }
  }
  if (input.manualLabor !== null && !Number.isFinite(input.manualLabor)) {
    errors.push("La mano de obra no es un número válido.");
  }

  input.parts.forEach((part, i) => {
    const n = i + 1;
    if (!part.articleId) errors.push(`Repuesto ${n}: elegí un artículo.`);
    if (!(Number.isFinite(part.quantity) && part.quantity > 0)) {
      errors.push(`Repuesto ${n}: la cantidad tiene que ser mayor a 0.`);
    }
    if (part.unitCost !== null && !isNonNegative(part.unitCost)) {
      errors.push(`Repuesto ${n}: el costo no puede ser negativo.`);
    }
  });

  input.costs.forEach((cost, i) => {
    const n = i + 1;
    if (!cost.description.trim()) errors.push(`Costo externo ${n}: falta el concepto.`);
    if (!isNonNegative(cost.amount)) errors.push(`Costo externo ${n}: cargá el monto.`);
  });

  const totals = computeJobTotals({
    parts: input.parts,
    costs: input.costs,
    dolarVenta: input.dolarVenta,
    total: input.total,
    manualLabor: input.manualLabor,
  });
  if (totals.faltaDolar) errors.push("Cargá el dólar venta para convertir los costos en USD.");

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    payload: {
      job: {
        job_date: input.jobDate,
        description,
        client_name: textOrNull(input.clientName),
        city: textOrNull(input.city),
        notes: textOrNull(input.notes),
        dolar_compra_rate: input.dolarCompra,
        dolar_venta_rate: input.dolarVenta,
        total_charged: input.total as number,
        labor_price: totals.manoDeObra,
        historical_materials_cost: totals.insumos,
      },
      parts: input.parts.map((part) => ({
        article_id: part.articleId,
        quantity: part.quantity,
        unit_cost: part.unitCost,
        unit_cost_currency: part.unitCostCurrency,
        unit_cost_usd: unitCostUsd(part, input.dolarVenta),
      })),
      costs: input.costs.map((cost) => ({
        description: cost.description.trim(),
        amount: cost.amount as number,
      })),
    },
  };
}
```

- [ ] **Step 4: Correr y ver que pasen**

Run: `npx vitest run src/lib/jobs`
Expected: PASS (todos los tests de `job-totals` y `job-input`).

- [ ] **Step 5: Commit**

```bash
git add src/lib/jobs/job-input.ts src/lib/jobs/job-input.test.ts
git commit -m "feat: validación del formulario de nuevo trabajo"
```

---

### Task 4: Servicio — crear, leer y borrar

**Files:**
- Modify: `src/lib/services/jobs.ts`

- [ ] **Step 1: Agregar imports y funciones**

Reemplazar la línea de import de tipos:

```ts
import type { Job } from "@/lib/supabase/types";
```

por:

```ts
import type { Job, JobCost, JobPart } from "@/lib/supabase/types";
import type { JobPayload } from "@/lib/jobs/job-input";
```

Y agregar al final del archivo:

```ts
export type JobDetail = Job & {
  parts: (JobPart & { article: { id: string; name: string } | null })[];
  costs: JobCost[];
};

/** Guarda el trabajo con sus repuestos (descontando stock) y costos. Devuelve el id. */
export async function createJob(payload: JobPayload): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_create_job", {
    p_job: payload.job,
    p_parts: payload.parts,
    p_costs: payload.costs,
  });
  if (error) throw error;
  return data as string;
}

export async function getJob(id: string): Promise<JobDetail | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select("*, parts:job_parts(*, article:articles(id, name)), costs:job_costs(*)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data as unknown as JobDetail | null;
}

/** Borra el trabajo y devuelve al stock los repuestos que usó. */
export async function deleteJob(id: string): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_delete_job", { p_job_id: id });
  if (error) throw error;
}
```

- [ ] **Step 2: Verificar tipos**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add src/lib/services/jobs.ts
git commit -m "feat: servicio para crear, leer y borrar trabajos"
```

---

### Task 5: Server actions

**Files:**
- Create: `src/app/(app)/trabajos/actions.ts`

- [ ] **Step 1: Escribir las actions**

```ts
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createJob, deleteJob } from "@/lib/services/jobs";
import { validateJobInput, type JobFormInput } from "@/lib/jobs/job-input";

/**
 * Valida de nuevo (por si el cliente se salteó la validación) y guarda.
 * Los errores esperables se devuelven; si sale bien, redirige al detalle.
 */
export async function createJobAction(input: JobFormInput): Promise<{ errors: string[] }> {
  const result = validateJobInput(input);
  if (!result.ok) return { errors: result.errors };

  let id: string;
  try {
    id = await createJob(result.payload);
  } catch (err) {
    console.error("[trabajos] no se pudo crear el trabajo:", err);
    return { errors: ["No se pudo guardar el trabajo. Probá de nuevo."] };
  }

  revalidatePath("/trabajos");
  revalidatePath("/stock", "layout");
  redirect(`/trabajos/${id}`);
}

export async function deleteJobAction(id: string) {
  await deleteJob(id);
  revalidatePath("/trabajos");
  revalidatePath("/stock", "layout");
}
```

- [ ] **Step 2: Verificar tipos y lint**

Run: `npx tsc --noEmit && npx eslint "src/app/(app)/trabajos"`
Expected: sin errores.

- [ ] **Step 3: Commit**

```bash
git add "src/app/(app)/trabajos/actions.ts"
git commit -m "feat: server actions para crear y borrar trabajos"
```

---

### Task 6: Helper `blurOnWheel` compartido

**Files:**
- Create: `src/lib/blur-on-wheel.ts`
- Modify: `src/app/(app)/importar-excel/page.tsx` (sacar la función local `blurOnWheel` y su comentario, importar la compartida)

- [ ] **Step 1: Crear el helper**

```ts
import type { WheelEvent } from "react";

/**
 * Con el foco en un campo numérico, la rueda del mouse cambia el valor en vez
 * de scrollear: en un formulario o tabla larga eso altera números sin que se
 * note. Sacarle el foco hace que la rueda vuelva a scrollear la página.
 * Uso: <Input type="number" onWheel={blurOnWheel} />
 */
export function blurOnWheel(e: WheelEvent<HTMLInputElement>) {
  e.currentTarget.blur();
}
```

- [ ] **Step 2: Usarlo en el importador**

En `src/app/(app)/importar-excel/page.tsx`, borrar este bloque:

```ts
// Con el foco en un campo numérico, la rueda del mouse cambia el valor en vez de
// scrollear: en una tabla larga eso altera cantidades sin que se note. Sacarle el
// foco hace que la rueda vuelva a scrollear la página.
function blurOnWheel(e: React.WheelEvent<HTMLInputElement>) {
  e.currentTarget.blur();
}
```

y agregar junto a los otros imports:

```ts
import { blurOnWheel } from "@/lib/blur-on-wheel";
```

- [ ] **Step 3: Verificar**

Run: `npx tsc --noEmit && npx eslint "src/app/(app)/importar-excel" src/lib/blur-on-wheel.ts`
Expected: sin errores.

- [ ] **Step 4: Commit**

```bash
git add src/lib/blur-on-wheel.ts "src/app/(app)/importar-excel/page.tsx"
git commit -m "refactor: blurOnWheel compartido para reusarlo en el formulario de trabajos"
```

---

### Task 7: Formulario y página "Nuevo trabajo"

**Files:**
- Create: `src/components/jobs/new-job-form.tsx`
- Create: `src/app/(app)/trabajos/nuevo/page.tsx`

- [ ] **Step 1: Escribir el formulario**

```tsx
"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { computeJobTotals, partLineArs } from "@/lib/jobs/job-totals";
import {
  validateJobInput,
  type JobCostInput,
  type JobFormInput,
  type JobPartInput,
} from "@/lib/jobs/job-input";
import { blurOnWheel } from "@/lib/blur-on-wheel";
import { createJobAction } from "@/app/(app)/trabajos/actions";
import type { Currency } from "@/lib/supabase/types";

export type PickerArticle = {
  id: string;
  name: string;
  stock_actual: number;
  last_cost_amount: number | null;
  last_cost_currency: Currency | null;
};

type PartRow = JobPartInput & { key: number };
type CostRow = JobCostInput & { key: number };

const ars = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

function toNumber(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

const selectClass =
  "h-9 rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function NewJobForm({
  articles,
  cities,
  defaultDate,
  defaultDolarCompra,
  defaultDolarVenta,
}: {
  articles: PickerArticle[];
  cities: string[];
  defaultDate: string;
  defaultDolarCompra: number | null;
  defaultDolarVenta: number | null;
}) {
  const [jobDate, setJobDate] = useState(defaultDate);
  const [description, setDescription] = useState("");
  const [clientName, setClientName] = useState("");
  const [city, setCity] = useState("");
  const [notes, setNotes] = useState("");
  const [dolarCompra, setDolarCompra] = useState<number | null>(defaultDolarCompra);
  const [dolarVenta, setDolarVenta] = useState<number | null>(defaultDolarVenta);
  const [total, setTotal] = useState<number | null>(null);
  const [manualLabor, setManualLabor] = useState<number | null>(null);
  const [parts, setParts] = useState<PartRow[]>([]);
  const [costs, setCosts] = useState<CostRow[]>([]);
  const [search, setSearch] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const keySeq = useRef(0);

  const articleById = useMemo(() => new Map(articles.map((a) => [a.id, a])), [articles]);
  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return articles.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 8);
  }, [articles, search]);

  const totals = computeJobTotals({ parts, costs, dolarVenta, total, manualLabor });

  // Cuánto se usa de cada artículo sumando todas las líneas, para el aviso de stock.
  const usedByArticle = new Map<string, number>();
  for (const p of parts) {
    usedByArticle.set(p.articleId, (usedByArticle.get(p.articleId) ?? 0) + (p.quantity || 0));
  }

  function nextKey() {
    keySeq.current += 1;
    return keySeq.current;
  }

  function addPart(article: PickerArticle) {
    setParts((prev) => [
      ...prev,
      {
        key: nextKey(),
        articleId: article.id,
        quantity: 1,
        unitCost: article.last_cost_amount,
        unitCostCurrency: article.last_cost_currency ?? "ARS",
      },
    ]);
    setSearch("");
  }

  function updatePart(key: number, patch: Partial<JobPartInput>) {
    setParts((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  }

  function updateCost(key: number, patch: Partial<JobCostInput>) {
    setCosts((prev) => prev.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  }

  function buildInput(): JobFormInput {
    return {
      jobDate,
      description,
      clientName,
      city,
      notes,
      dolarCompra,
      dolarVenta,
      total,
      manualLabor,
      parts: parts.map((p) => ({
        articleId: p.articleId,
        quantity: p.quantity,
        unitCost: p.unitCost,
        unitCostCurrency: p.unitCostCurrency,
      })),
      costs: costs.map((c) => ({ description: c.description, amount: c.amount })),
    };
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = buildInput();
    const check = validateJobInput(input);
    if (!check.ok) {
      setErrors(check.errors);
      return;
    }
    setErrors([]);
    startTransition(async () => {
      const result = await createJobAction(input);
      if (result?.errors.length) setErrors(result.errors);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Datos</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="job_date">Fecha</Label>
            <Input
              id="job_date"
              type="date"
              value={jobDate}
              onChange={(e) => setJobDate(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="client_name">Cliente</Label>
            <Input
              id="client_name"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
            />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="description">Trabajo</Label>
            <Input
              id="description"
              placeholder="Cambio de módulo iPhone 13"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="city">Ciudad</Label>
            <Input
              id="city"
              list="job-cities"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
            <datalist id="job-cities">
              {cities.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="dolar_compra">Dólar compra</Label>
              <Input
                id="dolar_compra"
                type="number"
                step="any"
                onWheel={blurOnWheel}
                value={dolarCompra ?? ""}
                onChange={(e) => setDolarCompra(toNumber(e.target.value))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dolar_venta">Dólar venta</Label>
              <Input
                id="dolar_venta"
                type="number"
                step="any"
                onWheel={blurOnWheel}
                value={dolarVenta ?? ""}
                onChange={(e) => setDolarVenta(toNumber(e.target.value))}
              />
            </div>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="notes">Observaciones</Label>
            <textarea
              id="notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Repuestos de stock</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {parts.map((part) => {
            const article = articleById.get(part.articleId);
            const remaining = (article?.stock_actual ?? 0) - (usedByArticle.get(part.articleId) ?? 0);
            const lineArs = partLineArs(part, dolarVenta);
            return (
              <div key={part.key} className="flex flex-wrap items-end gap-3 border-b pb-3">
                <div className="min-w-48 flex-1">
                  <div className="text-sm font-medium">{article?.name ?? "Artículo"}</div>
                  <div className="text-xs text-muted-foreground">
                    Stock: {article?.stock_actual ?? 0}
                    {part.unitCost === null && " · sin costo cargado"}
                  </div>
                  {remaining < 0 && (
                    <div className="text-xs text-destructive">
                      Stock insuficiente: quedaría en {remaining}
                    </div>
                  )}
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Cant.</Label>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    className="w-20"
                    onWheel={blurOnWheel}
                    value={Number.isFinite(part.quantity) ? part.quantity : ""}
                    onChange={(e) => updatePart(part.key, { quantity: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Costo unit.</Label>
                  <div className="flex gap-1">
                    <select
                      className={selectClass}
                      value={part.unitCostCurrency}
                      onChange={(e) =>
                        updatePart(part.key, { unitCostCurrency: e.target.value as Currency })
                      }
                    >
                      <option value="ARS">ARS</option>
                      <option value="USD">USD</option>
                    </select>
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      className="w-28"
                      onWheel={blurOnWheel}
                      value={part.unitCost ?? ""}
                      onChange={(e) => updatePart(part.key, { unitCost: toNumber(e.target.value) })}
                    />
                  </div>
                </div>
                <div className="w-28 text-right text-sm">
                  {lineArs === null ? "falta dólar" : ars.format(lineArs)}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setParts((prev) => prev.filter((p) => p.key !== part.key))}
                >
                  Quitar
                </Button>
              </div>
            );
          })}

          <div className="space-y-2">
            <Input
              placeholder="Buscar artículo para agregar..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {matches.length > 0 && (
              <ul className="divide-y rounded-md border">
                {matches.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-muted"
                      onClick={() => addPart(a)}
                    >
                      <span>{a.name}</span>
                      <span className="text-muted-foreground">Stock: {a.stock_actual}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {search.trim() && matches.length === 0 && (
              <p className="text-sm text-muted-foreground">Ningún artículo coincide.</p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Costos externos</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Tercerizados y compras del día que no están en stock. No tocan el stock.
          </p>
          {costs.map((cost) => (
            <div key={cost.key} className="flex flex-wrap items-center gap-3">
              <Input
                className="min-w-48 flex-1"
                placeholder="Tercerizado: cambio de placa (Juan)"
                value={cost.description}
                onChange={(e) => updateCost(cost.key, { description: e.target.value })}
              />
              <Input
                type="number"
                min="0"
                step="any"
                className="w-32"
                placeholder="Monto $"
                onWheel={blurOnWheel}
                value={cost.amount ?? ""}
                onChange={(e) => updateCost(cost.key, { amount: toNumber(e.target.value) })}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setCosts((prev) => prev.filter((c) => c.key !== cost.key))}
              >
                Quitar
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              setCosts((prev) => [...prev, { key: nextKey(), description: "", amount: null }])
            }
          >
            + Agregar costo externo
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Montos</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="total">Total cobrado ($)</Label>
            <Input
              id="total"
              type="number"
              min="0"
              step="any"
              onWheel={blurOnWheel}
              value={total ?? ""}
              onChange={(e) => setTotal(toNumber(e.target.value))}
            />
          </div>
          <div className="space-y-2">
            <Label>Insumos</Label>
            <div className="flex h-9 items-center text-sm font-medium">
              {ars.format(totals.insumos)}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="labor">Mano de obra ($)</Label>
            <div className="flex gap-2">
              <Input
                id="labor"
                type="number"
                step="any"
                onWheel={blurOnWheel}
                value={totals.manoDeObra}
                onChange={(e) => setManualLabor(toNumber(e.target.value))}
              />
              {manualLabor !== null && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setManualLabor(null)}
                >
                  Recalcular
                </Button>
              )}
            </div>
            {totals.manoDeObra < 0 && (
              <p className="text-xs text-destructive">Trabajo a pérdida</p>
            )}
          </div>
        </CardContent>
      </Card>

      {errors.length > 0 && (
        <ul className="space-y-1 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          {errors.map((err) => (
            <li key={err}>{err}</li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Guardando..." : "Guardar trabajo"}
        </Button>
        <Button type="button" variant="ghost" asChild>
          <Link href="/trabajos">Cancelar</Link>
        </Button>
      </div>
    </form>
  );
}
```

- [ ] **Step 2: Escribir la página**

`src/app/(app)/trabajos/nuevo/page.tsx`:

```tsx
import { listArticles } from "@/lib/services/stock";
import { listJobCities } from "@/lib/services/jobs";
import { getTodayExchangeRate } from "@/lib/fx/get-rate";
import { NewJobForm } from "@/components/jobs/new-job-form";

function todayInArgentina(): string {
  // en-CA formatea como AAAA-MM-DD, que es lo que espera <input type="date">.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
}

export default async function NuevoTrabajoPage() {
  const [articles, cities, rate] = await Promise.all([
    listArticles(),
    listJobCities(),
    getTodayExchangeRate(),
  ]);
  // "fallback" es un valor de emergencia (1000), no una cotización real: mejor vacío.
  const hasRate = rate.source !== "fallback";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className="text-2xl font-semibold">Nuevo trabajo</h1>
      <NewJobForm
        articles={articles.map((a) => ({
          id: a.id,
          name: a.name,
          stock_actual: Number(a.stock_actual),
          last_cost_amount: a.last_cost_amount === null ? null : Number(a.last_cost_amount),
          last_cost_currency: a.last_cost_currency,
        }))}
        cities={cities}
        defaultDate={todayInArgentina()}
        defaultDolarCompra={hasRate ? Number(rate.usd_ars_buy) : null}
        defaultDolarVenta={hasRate ? Number(rate.usd_ars_sell) : null}
      />
    </div>
  );
}
```

- [ ] **Step 3: Verificar**

Run: `npx tsc --noEmit && npx eslint src/components/jobs "src/app/(app)/trabajos"`
Expected: sin errores.

- [ ] **Step 4: Commit**

```bash
git add src/components/jobs/new-job-form.tsx "src/app/(app)/trabajos/nuevo/page.tsx"
git commit -m "feat: formulario para cargar un trabajo terminado"
```

---

### Task 8: Detalle del trabajo y borrado

**Files:**
- Create: `src/components/jobs/delete-job-dialog.tsx`
- Create: `src/app/(app)/trabajos/[id]/page.tsx`

- [ ] **Step 1: Escribir el diálogo de borrado**

```tsx
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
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
import { deleteJobAction } from "@/app/(app)/trabajos/actions";

export function DeleteJobDialog({
  jobId,
  description,
  partsCount,
}: {
  jobId: string;
  description: string;
  partsCount: number;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function handleDelete() {
    setError(null);
    startTransition(async () => {
      try {
        await deleteJobAction(jobId);
        router.push("/trabajos");
      } catch (err) {
        console.error("[trabajos] no se pudo borrar el trabajo:", err);
        setError("No se pudo borrar el trabajo. Probá de nuevo.");
      }
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button variant="destructive">Borrar</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Borrar &quot;{description}&quot;?</AlertDialogTitle>
          <AlertDialogDescription>
            El trabajo se elimina.
            {partsCount > 0
              ? ` Los ${partsCount} repuestos que usó vuelven al stock.`
              : " No usó repuestos de stock, así que el stock no cambia."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancelar</AlertDialogCancel>
          <Button variant="destructive" onClick={handleDelete} disabled={pending}>
            {pending ? "Borrando..." : "Sí, borrar"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
```

- [ ] **Step 2: Escribir la página de detalle**

`src/app/(app)/trabajos/[id]/page.tsx`:

```tsx
import Link from "next/link";
import { notFound } from "next/navigation";
import { getJob } from "@/lib/services/jobs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DeleteJobDialog } from "@/components/jobs/delete-job-dialog";

const ars = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

function money(value: number | null): string {
  return value === null ? "—" : ars.format(Number(value));
}

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export default async function TrabajoDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const job = await getJob(id);
  if (!job) notFound();

  const partsCount = job.parts.reduce((sum, p) => sum + Number(p.quantity), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/trabajos" className="text-sm text-muted-foreground hover:underline">
            ← Trabajos
          </Link>
          <h1 className="text-2xl font-semibold">{job.description ?? "Trabajo"}</h1>
          <p className="text-sm text-muted-foreground">
            {formatDate(job.job_date)}
            {job.client_name && ` · ${job.client_name}`}
            {job.city && ` · ${job.city}`}
          </p>
        </div>
        <DeleteJobDialog
          jobId={job.id}
          description={job.description ?? "este trabajo"}
          partsCount={partsCount}
        />
      </div>

      {job.notes && <p className="text-sm">{job.notes}</p>}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Total cobrado</div>
            <div className="text-2xl font-semibold">{money(job.total_charged)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Insumos</div>
            <div className="text-2xl font-semibold">{money(job.historical_materials_cost)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Mano de obra</div>
            <div className="text-2xl font-semibold">{money(job.labor_price)}</div>
          </CardContent>
        </Card>
      </div>

      <p className="text-sm text-muted-foreground">
        Dólar compra {job.dolar_compra_rate ?? "—"} · Dólar venta {job.dolar_venta_rate ?? "—"}
      </p>

      <Card>
        <CardHeader>
          <CardTitle>Repuestos de stock</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Artículo</TableHead>
                <TableHead className="text-right">Cantidad</TableHead>
                <TableHead className="text-right">Costo unitario</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {job.parts.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} className="py-6 text-center text-muted-foreground">
                    Sin repuestos de stock.
                  </TableCell>
                </TableRow>
              )}
              {job.parts.map((part) => (
                <TableRow key={part.id}>
                  <TableCell>
                    {part.article ? (
                      <Link href={`/stock/${part.article.id}`} className="hover:underline">
                        {part.article.name}
                      </Link>
                    ) : (
                      "Artículo borrado"
                    )}
                  </TableCell>
                  <TableCell className="text-right">{part.quantity}</TableCell>
                  <TableCell className="text-right">
                    {part.unit_cost === null
                      ? "—"
                      : `${part.unit_cost_currency ?? ""} ${part.unit_cost}`}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Costos externos</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Concepto</TableHead>
                <TableHead className="text-right">Monto</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {job.costs.length === 0 && (
                <TableRow>
                  <TableCell colSpan={2} className="py-6 text-center text-muted-foreground">
                    Sin costos externos.
                  </TableCell>
                </TableRow>
              )}
              {job.costs.map((cost) => (
                <TableRow key={cost.id}>
                  <TableCell>{cost.description}</TableCell>
                  <TableCell className="text-right">{money(cost.amount)}</TableCell>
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

- [ ] **Step 3: Verificar**

Run: `npx tsc --noEmit && npx eslint src/components/jobs "src/app/(app)/trabajos"`
Expected: sin errores.

- [ ] **Step 4: Commit**

```bash
git add src/components/jobs/delete-job-dialog.tsx "src/app/(app)/trabajos/[id]/page.tsx"
git commit -m "feat: detalle de un trabajo con borrado que devuelve el stock"
```

---

### Task 9: Listado — botón "Nuevo trabajo" y links al detalle

**Files:**
- Modify: `src/app/(app)/trabajos/page.tsx`

- [ ] **Step 1: Importar `Link`**

Agregar como primera línea del archivo:

```tsx
import Link from "next/link";
```

- [ ] **Step 2: Botón en el encabezado**

Reemplazar:

```tsx
      <div>
        <h1 className="text-2xl font-semibold">Trabajos</h1>
        <p className="text-sm text-muted-foreground">
          {jobs.length} trabajos{filtered && " (filtrados)"} · Total cobrado {money(totalCharged)}
          {" · "}Mano de obra {money(totalLabor)}
        </p>
      </div>
```

por:

```tsx
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Trabajos</h1>
          <p className="text-sm text-muted-foreground">
            {jobs.length} trabajos{filtered && " (filtrados)"} · Total cobrado {money(totalCharged)}
            {" · "}Mano de obra {money(totalLabor)}
          </p>
        </div>
        <Button asChild>
          <Link href="/trabajos/nuevo">+ Nuevo trabajo</Link>
        </Button>
      </div>
```

- [ ] **Step 3: Link al detalle en cada fila**

Reemplazar:

```tsx
                    <div className="font-medium">{job.description ?? "—"}</div>
```

por:

```tsx
                    <Link href={`/trabajos/${job.id}`} className="font-medium hover:underline">
                      {job.description ?? "—"}
                    </Link>
```

- [ ] **Step 4: Ajustar el texto de lista vacía**

Reemplazar:

```tsx
                      : "Todavía no hay trabajos. Podés importarlos desde Importar Excel."}
```

por:

```tsx
                      : "Todavía no hay trabajos. Cargá uno con \"Nuevo trabajo\" o importalos desde Importar Excel."}
```

- [ ] **Step 5: Verificar todo**

Run: `npx vitest run && npx tsc --noEmit && npx eslint src`
Expected: todos los tests pasan, sin errores de tipos ni de lint.

- [ ] **Step 6: Commit**

```bash
git add "src/app/(app)/trabajos/page.tsx"
git commit -m "feat: botón Nuevo trabajo y link al detalle en el listado"
```

---

### Task 10: Verificación manual en la app (con el usuario)

Requiere que el usuario haya aplicado `0006_trabajos_carga_diaria.sql` (Task 1, Step 5).

- [ ] **Step 1:** Con `npm run dev` corriendo, pedirle al usuario que anote el stock de un artículo (por ejemplo el Cargador 20W Apple).
- [ ] **Step 2:** Cargar un trabajo de prueba en `/trabajos/nuevo` con ese artículo (cantidad 1), un costo externo y un total. Verificar: redirige al detalle, insumos = repuesto + costo externo, mano de obra = total − insumos.
- [ ] **Step 3:** En la ficha del artículo, el stock bajó 1 y el historial muestra "Consumo en trabajo".
- [ ] **Step 4:** Probar el aviso: elegir un artículo con más cantidad que su stock → aparece "Stock insuficiente: quedaría en −N" y aun así se puede guardar.
- [ ] **Step 5:** Borrar el trabajo de prueba desde el detalle → vuelve al listado; en la ficha del artículo el stock volvió y el historial muestra "Devolución".
- [ ] **Step 6:** Si todo está bien, ofrecer merge de `carga-diaria-trabajos` a `master` (con `superpowers:finishing-a-development-branch`).
