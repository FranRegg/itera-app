# Editar trabajos — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Editar un trabajo ya cargado (datos, repuestos con ajuste de stock, costos externos, mano de obra) y borrar cobros desde la ficha.

**Architecture:** La migración 0011 agrega `fn_update_job` (reemplaza repuestos/costos/movimientos en una transacción; los triggers corrigen el stock) y `fn_delete_job_payment` (borra el ingreso y ajusta total y mano de obra). `job-edit.ts` convierte un trabajo guardado en valores del formulario (caso importado, mano de obra manual, stock disponible). El formulario de "Nuevo trabajo" gana un modo edición; la página `/trabajos/[id]/editar` lo usa.

**Tech Stack:** Next.js 16 App Router, React 19, Supabase (Postgres + RPC), vitest, shadcn/ui.

**Spec:** `docs/superpowers/specs/2026-12-02-editar-trabajos-design.md`

**Convenciones:** imports de valores dentro de `src/lib` relativos; verificación con `npx vitest run`, `npx tsc --noEmit`, `npx eslint src`; commits con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Rama: `editar-trabajos`.

---

## Archivos

- Create `supabase/migrations/0011_editar_trabajos.sql`
- Create `src/lib/jobs/job-edit.ts` (+ test)
- Modify `src/lib/jobs/job-input.ts` (+ test) — opción `fixedTotal`
- Modify `src/lib/services/jobs.ts` — `updateJob`, `deleteJobPayment`
- Modify `src/app/(app)/trabajos/actions.ts` — `updateJobAction`, `deleteJobPaymentAction`
- Modify `src/components/jobs/new-job-form.tsx` — modo edición
- Create `src/app/(app)/trabajos/[id]/editar/page.tsx`
- Create `src/components/jobs/delete-job-payment-button.tsx`
- Modify `src/app/(app)/trabajos/[id]/page.tsx` — botón Editar y borrar cobro

---

### Task 1: Migración 0011

**Files:** Create `supabase/migrations/0011_editar_trabajos.sql`

- [ ] **Step 1: Escribir la migración**

```sql
-- Edición de trabajos y borrado de cobros.

-- Reemplaza datos, repuestos, costos y consumos de stock de un trabajo.
-- No toca total cobrado, estado ni precio acordado. Los triggers de
-- stock_movements corrigen el stock con la diferencia.
create function public.fn_update_job(p_job_id uuid, p_job jsonb, p_parts jsonb, p_costs jsonb)
returns void
language plpgsql
security invoker
as $$
declare
  v_part jsonb;
  v_cost jsonb;
  v_date date := (p_job ->> 'job_date')::date;
  v_description text := p_job ->> 'description';
  v_materials numeric := coalesce((p_job ->> 'historical_materials_cost')::numeric, 0);
  v_manual boolean := coalesce((p_job ->> 'labor_is_manual')::boolean, false);
begin
  perform 1 from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'Trabajo no encontrado';
  end if;

  update public.jobs
  set job_date = v_date,
      description = v_description,
      client_name = p_job ->> 'client_name',
      city = p_job ->> 'city',
      notes = p_job ->> 'notes',
      dolar_compra_rate = (p_job ->> 'dolar_compra_rate')::numeric,
      dolar_venta_rate = (p_job ->> 'dolar_venta_rate')::numeric,
      historical_materials_cost = v_materials,
      labor_is_manual = v_manual,
      labor_price = case
        when v_manual then (p_job ->> 'labor_price')::numeric
        else total_charged - v_materials
      end
  where id = p_job_id;

  delete from public.stock_movements where job_id = p_job_id and type = 'job_consumption';
  delete from public.job_parts where job_id = p_job_id;
  delete from public.job_costs where job_id = p_job_id;

  for v_part in select * from jsonb_array_elements(coalesce(p_parts, '[]'::jsonb)) loop
    insert into public.job_parts (job_id, article_id, quantity, unit_cost, unit_cost_currency, unit_cost_usd)
    values (
      p_job_id,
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
      p_job_id,
      'Trabajo: ' || v_description
    );
  end loop;

  for v_cost in select * from jsonb_array_elements(coalesce(p_costs, '[]'::jsonb)) loop
    insert into public.job_costs (job_id, description, amount)
    values (p_job_id, v_cost ->> 'description', (v_cost ->> 'amount')::numeric);
  end loop;

  -- Los cobros conservan monto y fecha; solo se actualiza su descripción.
  update public.transactions
  set description = 'Trabajo: ' || v_description
  where job_id = p_job_id and category = 'trabajo';
end;
$$;

-- Borra un cobro: el trigger devuelve el saldo a la cuenta; el trabajo
-- descuenta el monto en pesos y recalcula la mano de obra si no es manual.
create function public.fn_delete_job_payment(p_transaction_id uuid)
returns uuid
language plpgsql
security invoker
as $$
declare
  v_job_id uuid;
  v_ars numeric;
begin
  select job_id, round(amount * exchange_rate, 2) into v_job_id, v_ars
  from public.transactions
  where id = p_transaction_id and job_id is not null;
  if not found then
    raise exception 'Cobro no encontrado';
  end if;

  perform 1 from public.jobs where id = v_job_id for update;
  delete from public.transactions where id = p_transaction_id;

  update public.jobs
  set total_charged = total_charged - v_ars,
      labor_price = case
        when labor_is_manual then labor_price
        else total_charged - v_ars - coalesce(historical_materials_cost, 0)
      end
  where id = v_job_id;

  return v_job_id;
end;
$$;
```

- [ ] **Step 2: Commit**

```bash
git add supabase/migrations/0011_editar_trabajos.sql
git commit -m "feat: funciones para editar trabajos y borrar cobros"
```

---

### Task 2: `job-edit.ts`

**Files:** Create `src/lib/jobs/job-edit.ts`, test `src/lib/jobs/job-edit.test.ts`

- [ ] **Step 1: Test que falla**

```ts
import { describe, expect, it } from "vitest";
import { IMPORTED_COST_LABEL, jobToFormInput, stockForEdit, type EditableJob } from "./job-edit";

const base: EditableJob = {
  job_date: "2026-11-30",
  description: "Cambio de batería iPhone 11",
  client_name: "Ana",
  city: null,
  notes: null,
  dolar_compra_rate: 1200,
  dolar_venta_rate: 1250,
  total_charged: 50000,
  labor_price: 30000,
  historical_materials_cost: 20000,
  labor_is_manual: false,
  parts: [{ article_id: "a1", quantity: 1, unit_cost: 16, unit_cost_currency: "USD" }],
  costs: [],
};

describe("jobToFormInput", () => {
  it("pasa datos y repuestos; la mano de obra se recalcula si coincide", () => {
    expect(jobToFormInput(base)).toEqual({
      jobDate: "2026-11-30",
      description: "Cambio de batería iPhone 11",
      clientName: "Ana",
      city: "",
      notes: "",
      dolarCompra: 1200,
      dolarVenta: 1250,
      manualLabor: null,
      parts: [{ articleId: "a1", quantity: 1, unitCost: 16, unitCostCurrency: "USD" }],
      costs: [],
    });
  });

  it("trabajo importado: los insumos pasan a un costo externo", () => {
    const result = jobToFormInput({
      ...base,
      parts: [],
      historical_materials_cost: 12000,
      labor_price: 38000,
    });
    expect(result.costs).toEqual([{ description: IMPORTED_COST_LABEL, amount: 12000 }]);
    expect(result.manualLabor).toBeNull();
  });

  it("mano de obra manual si estaba marcada o si no coincide", () => {
    expect(jobToFormInput({ ...base, labor_is_manual: true }).manualLabor).toBe(30000);
    expect(jobToFormInput({ ...base, labor_price: 25000 }).manualLabor).toBe(25000);
  });

  it("sin insumos ni repuestos no agrega costo", () => {
    const result = jobToFormInput({ ...base, parts: [], historical_materials_cost: 0, labor_price: 50000 });
    expect(result.costs).toEqual([]);
  });
});

describe("stockForEdit", () => {
  it("suma al stock lo que el trabajo ya tenía descontado", () => {
    expect(
      stockForEdit(
        [
          { id: "a1", name: "Batería", stock_actual: 2 },
          { id: "a2", name: "Módulo", stock_actual: 0 },
        ],
        [
          { article_id: "a1", quantity: 1 },
          { article_id: "a1", quantity: 2 },
        ]
      )
    ).toEqual([
      { id: "a1", name: "Batería", stock_actual: 5 },
      { id: "a2", name: "Módulo", stock_actual: 0 },
    ]);
  });
});
```

- [ ] **Step 2: Correr y ver que falla**

Run: `npx vitest run src/lib/jobs/job-edit.test.ts` → FAIL "Cannot find module './job-edit'".

- [ ] **Step 3: Implementación**

```ts
import type { Currency } from "@/lib/supabase/types";
import type { JobCostInput, JobPartInput } from "./job-input";
import { computeJobTotals } from "./job-totals";

export const IMPORTED_COST_LABEL = "Insumos (importado del Excel)";

/** Lo que hace falta de un trabajo guardado para editarlo (números ya convertidos). */
export type EditableJob = {
  job_date: string;
  description: string | null;
  client_name: string | null;
  city: string | null;
  notes: string | null;
  dolar_compra_rate: number | null;
  dolar_venta_rate: number | null;
  total_charged: number;
  labor_price: number;
  historical_materials_cost: number | null;
  labor_is_manual: boolean;
  parts: { article_id: string; quantity: number; unit_cost: number | null; unit_cost_currency: Currency | null }[];
  costs: { description: string; amount: number }[];
};

/** Valores iniciales del formulario en modo edición. */
export type JobFormInitial = {
  jobDate: string;
  description: string;
  clientName: string;
  city: string;
  notes: string;
  dolarCompra: number | null;
  dolarVenta: number | null;
  manualLabor: number | null;
  parts: JobPartInput[];
  costs: JobCostInput[];
};

export function jobToFormInput(job: EditableJob): JobFormInitial {
  const parts: JobPartInput[] = job.parts.map((p) => ({
    articleId: p.article_id,
    quantity: p.quantity,
    unitCost: p.unit_cost,
    unitCostCurrency: p.unit_cost_currency ?? "ARS",
  }));
  let costs: JobCostInput[] = job.costs.map((c) => ({ description: c.description, amount: c.amount }));

  // Importados del Excel: insumos como número suelto, sin repuestos ni costos.
  const materials = job.historical_materials_cost ?? 0;
  if (parts.length === 0 && costs.length === 0 && materials > 0) {
    costs = [{ description: IMPORTED_COST_LABEL, amount: materials }];
  }

  const totals = computeJobTotals({
    parts,
    costs,
    dolarVenta: job.dolar_venta_rate,
    total: job.total_charged,
    manualLabor: null,
  });
  const matches = !totals.faltaDolar && Math.abs(totals.manoDeObra - job.labor_price) < 0.01;

  return {
    jobDate: job.job_date,
    description: job.description ?? "",
    clientName: job.client_name ?? "",
    city: job.city ?? "",
    notes: job.notes ?? "",
    dolarCompra: job.dolar_compra_rate,
    dolarVenta: job.dolar_venta_rate,
    manualLabor: job.labor_is_manual || !matches ? job.labor_price : null,
    parts,
    costs,
  };
}

/** Stock disponible al editar: el actual más lo que el trabajo ya tenía descontado. */
export function stockForEdit<T extends { id: string; stock_actual: number }>(
  articles: T[],
  jobParts: { article_id: string; quantity: number }[]
): T[] {
  const used = new Map<string, number>();
  for (const p of jobParts) used.set(p.article_id, (used.get(p.article_id) ?? 0) + p.quantity);
  return articles.map((a) => ({ ...a, stock_actual: a.stock_actual + (used.get(a.id) ?? 0) }));
}
```

- [ ] **Step 4: Correr y ver que pasa** — `npx vitest run src/lib/jobs/job-edit.test.ts` → 5 passed.

- [ ] **Step 5: Commit**

```bash
git add src/lib/jobs/job-edit.ts src/lib/jobs/job-edit.test.ts
git commit -m "feat: convertir un trabajo guardado en valores del formulario"
```

---

### Task 3: `validateJobInput` con total fijo

**Files:** Modify `src/lib/jobs/job-input.ts`, test `src/lib/jobs/job-input.test.ts`

- [ ] **Step 1: Test que falla** (agregar al final del `describe`)

```ts
  it("modo edición: total fijo, sin validar ni mandar cobros", () => {
    const result = validateJobInput(
      { ...base, payments: [{ accountId: "x", amount: null, rate: null }] },
      accounts,
      { fixedTotal: 70000 }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.job.total_charged).toBe(70000);
    expect(result.payload.job.labor_price).toBe(70000);
    expect(result.payload.payments).toEqual([]);
  });
```

- [ ] **Step 2: Correr y ver que falla** — `npx vitest run src/lib/jobs/job-input.test.ts` → FAIL.

- [ ] **Step 3: Implementación** en `job-input.ts`:

1. Firma:

```ts
export function validateJobInput(
  input: JobFormInput,
  accounts: PaymentAccount[],
  options?: { fixedTotal?: number }
): JobValidation {
  const fixedTotal = options?.fixedTotal;
```

2. Reemplazar `errors.push(...validatePayments(input.payments, accounts));` por:

```ts
  if (fixedTotal === undefined) errors.push(...validatePayments(input.payments, accounts));
```

3. Reemplazar `const total = paymentsTotalArs(input.payments, accounts);` por:

```ts
  const total = fixedTotal ?? paymentsTotalArs(input.payments, accounts);
```

4. En el payload, `payments: input.payments.map(...)` pasa a `payments: fixedTotal !== undefined ? [] : input.payments.map(...)` (mismo map de hoy).

- [ ] **Step 4: Correr** — `npx vitest run src/lib/jobs` → todos pasan.

- [ ] **Step 5: Commit**

```bash
git add src/lib/jobs/job-input.ts src/lib/jobs/job-input.test.ts
git commit -m "feat: validación de trabajos en modo edición"
```

---

### Task 4: Servicio y acciones

**Files:** Modify `src/lib/services/jobs.ts`, `src/app/(app)/trabajos/actions.ts`

- [ ] **Step 1: Servicio** (agregar al final de `jobs.ts`)

```ts
/** Reemplaza datos, repuestos y costos del trabajo; el stock se ajusta en la base. */
export async function updateJob(jobId: string, payload: JobPayload): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_update_job", {
    p_job_id: jobId,
    p_job: payload.job,
    p_parts: payload.parts,
    p_costs: payload.costs,
  });
  if (error) throw error;
}

/** Borra un cobro del trabajo y devuelve el id del trabajo. */
export async function deleteJobPayment(transactionId: string): Promise<string> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_delete_job_payment", { p_transaction_id: transactionId });
  if (error) throw error;
  return data as string;
}
```

- [ ] **Step 2: Acciones** — en `actions.ts` agregar `deleteJobPayment`, `getJob` y `updateJob` al import de `@/lib/services/jobs`, y al final:

```ts
export async function updateJobAction(jobId: string, input: JobFormInput): Promise<{ errors: string[] }> {
  const job = await getJob(jobId);
  if (!job) return { errors: ["El trabajo ya no existe."] };
  const result = validateJobInput(input, [], { fixedTotal: Number(job.total_charged) });
  if (!result.ok) return { errors: result.errors };

  try {
    await updateJob(jobId, result.payload);
  } catch (err) {
    console.error("[trabajos] no se pudo editar el trabajo:", err);
    return { errors: ["No se pudieron guardar los cambios. Probá de nuevo."] };
  }

  revalidateJob(jobId);
  revalidatePath("/stock", "layout");
  revalidatePath("/finanzas");
  redirect(`/trabajos/${jobId}`);
}

export async function deleteJobPaymentAction(transactionId: string): Promise<{ errors: string[] }> {
  let jobId: string;
  try {
    jobId = await deleteJobPayment(transactionId);
  } catch (err) {
    console.error("[trabajos] no se pudo borrar el cobro:", err);
    return { errors: ["No se pudo borrar el cobro. Probá de nuevo."] };
  }
  revalidateJob(jobId);
  revalidatePath("/finanzas");
  return { errors: [] };
}
```

- [ ] **Step 3: Verificar y commitear** — `npx tsc --noEmit && npx eslint src` → limpio.

```bash
git add src/lib/services/jobs.ts "src/app/(app)/trabajos/actions.ts"
git commit -m "feat: servicio y acciones para editar trabajos y borrar cobros"
```

---

### Task 5: Formulario en modo edición

**Files:** Modify `src/components/jobs/new-job-form.tsx`

- [ ] **Step 1: Cambios**

1. Imports: `import type { JobFormInitial } from "@/lib/jobs/job-edit";` y agregar `updateJobAction` al import de `@/app/(app)/trabajos/actions`.
2. Props: agregar al tipo y a la desestructuración

```tsx
  edit,
}: {
  ...
  /** Modo edición: valores iniciales y total cobrado fijo (los cobros se manejan en la ficha). */
  edit?: { jobId: string; fixedTotal: number; status: JobStatus; agreedPrice: number | null; initial: JobFormInitial };
}) {
```

3. Estado inicial desde `edit` (reemplazar los `useState` correspondientes):

```tsx
  const init = edit?.initial;
  const [jobDate, setJobDate] = useState(init?.jobDate ?? defaultDate);
  const [description, setDescription] = useState(init?.description ?? "");
  const [clientName, setClientName] = useState(init?.clientName ?? "");
  const [city, setCity] = useState(init?.city ?? "");
  const [notes, setNotes] = useState(init?.notes ?? "");
  const [status, setStatus] = useState<JobStatus>(edit?.status ?? "in_progress");
  const [agreedPrice, setAgreedPrice] = useState<number | null>(edit?.agreedPrice ?? null);
  const [dolarCompra, setDolarCompra] = useState<number | null>(init ? init.dolarCompra : defaultDolarCompra);
  const [dolarVenta, setDolarVenta] = useState<number | null>(init ? init.dolarVenta : defaultDolarVenta);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [manualLabor, setManualLabor] = useState<number | null>(init?.manualLabor ?? null);
  const [parts, setParts] = useState<PartRow[]>(() => (init?.parts ?? []).map((p, i) => ({ ...p, key: i + 1 })));
  const [costs, setCosts] = useState<CostRow[]>(() =>
    (init?.costs ?? []).map((c, i) => ({ ...c, key: 1000 + i }))
  );
```

y `const keySeq = useRef(2000);` (las claves nuevas no chocan con las iniciales).

4. Total: `const total = edit ? edit.fixedTotal : paymentsTotalArs(paymentInputs, accounts);`
5. `handleSubmit`: la validación del cliente y el envío pasan a

```tsx
    const check = validateJobInput(input, accounts, edit ? { fixedTotal: edit.fixedTotal } : undefined);
    ...
    startTransition(async () => {
      const result = edit ? await updateJobAction(edit.jobId, input) : await createJobAction(input);
      if (result?.errors.length) setErrors(result.errors);
    });
```

6. Los campos Estado y Precio acordado se muestran solo al crear: envolver los dos `<div>` en `{!edit && (<>...</>)}`.
7. La card "Cobros" se muestra solo al crear: envolverla en `{!edit && (...)}`.
8. En "Montos", debajo del total: `{edit && <p className="text-xs text-muted-foreground">Se cambia desde los cobros de la ficha.</p>}`.
9. Botones: texto `{pending ? "Guardando..." : edit ? "Guardar cambios" : "Guardar trabajo"}` y el link Cancelar a `edit ? `/trabajos/${edit.jobId}` : "/trabajos"`.

- [ ] **Step 2: Verificar y commitear** — `npx tsc --noEmit && npx eslint src && npx vitest run`.

```bash
git add src/components/jobs/new-job-form.tsx
git commit -m "feat: formulario de trabajo en modo edición"
```

---

### Task 6: Página de edición

**Files:** Create `src/app/(app)/trabajos/[id]/editar/page.tsx`

- [ ] **Step 1: Página**

```tsx
import { notFound } from "next/navigation";
import { getJob, listJobCities } from "@/lib/services/jobs";
import { listArticles } from "@/lib/services/stock";
import { listAccounts } from "@/lib/services/finance";
import { NewJobForm } from "@/components/jobs/new-job-form";
import { jobToFormInput, stockForEdit } from "@/lib/jobs/job-edit";
import { todayInArgentina } from "@/lib/dates";

function num(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

export default async function EditarTrabajoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [job, articles, accounts, cities] = await Promise.all([
    getJob(id),
    listArticles(),
    listAccounts(),
    listJobCities(),
  ]);
  if (!job) notFound();

  const parts = job.parts.map((p) => ({
    article_id: p.article_id,
    quantity: Number(p.quantity),
    unit_cost: num(p.unit_cost),
    unit_cost_currency: p.unit_cost_currency,
  }));
  const initial = jobToFormInput({
    job_date: job.job_date,
    description: job.description,
    client_name: job.client_name,
    city: job.city,
    notes: job.notes,
    dolar_compra_rate: num(job.dolar_compra_rate),
    dolar_venta_rate: num(job.dolar_venta_rate),
    total_charged: Number(job.total_charged),
    labor_price: Number(job.labor_price),
    historical_materials_cost: num(job.historical_materials_cost),
    labor_is_manual: job.labor_is_manual,
    parts,
    costs: job.costs.map((c) => ({ description: c.description, amount: Number(c.amount) })),
  });

  const pickerArticles = stockForEdit(
    articles.map((a) => ({
      id: a.id,
      name: a.name,
      stock_actual: Number(a.stock_actual),
      last_cost_amount: num(a.last_cost_amount),
      last_cost_currency: a.last_cost_currency,
    })),
    parts
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className="text-2xl font-semibold">Editar trabajo</h1>
      <NewJobForm
        articles={pickerArticles}
        accounts={accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
        cities={cities}
        defaultDate={todayInArgentina()}
        defaultDolarCompra={null}
        defaultDolarVenta={null}
        edit={{
          jobId: job.id,
          fixedTotal: Number(job.total_charged),
          status: job.status,
          agreedPrice: num(job.agreed_price),
          initial,
        }}
      />
    </div>
  );
}
```

- [ ] **Step 2: Verificar y commitear** — `npx tsc --noEmit && npx eslint src`.

```bash
git add "src/app/(app)/trabajos/[id]/editar/page.tsx"
git commit -m "feat: página para editar un trabajo"
```

---

### Task 7: Ficha — Editar y borrar cobro

**Files:** Create `src/components/jobs/delete-job-payment-button.tsx`; modify `src/app/(app)/trabajos/[id]/page.tsx`

- [ ] **Step 1: Botón de borrar cobro**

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
import { deleteJobPaymentAction } from "@/app/(app)/trabajos/actions";

export function DeleteJobPaymentButton({ transactionId, label }: { transactionId: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleDelete() {
    startTransition(async () => {
      setError(null);
      const result = await deleteJobPaymentAction(transactionId);
      if (result.errors.length > 0) setError(result.errors[0]);
      else setOpen(false);
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <AlertDialogTrigger asChild>
        <Button variant="ghost" size="sm">
          Borrar
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>¿Borrar este cobro?</AlertDialogTitle>
          <AlertDialogDescription>
            Se borra el cobro de {label}: el saldo de la cuenta y el total cobrado del trabajo se descuentan.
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

- [ ] **Step 2: Ficha**

1. Imports: `import { Button } from "@/components/ui/button";` y `import { DeleteJobPaymentButton } from "@/components/jobs/delete-job-payment-button";`.
2. Junto al `<DeleteJobDialog ... />` del encabezado, envolver en un grupo con el botón Editar:

```tsx
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <Link href={`/trabajos/${job.id}/editar`}>Editar</Link>
          </Button>
          <DeleteJobDialog ... />
        </div>
```

3. Tabla de cobros: agregar `<TableHead />` al final del header, `colSpan={5}` en la fila vacía, y al final de cada fila:

```tsx
                  <TableCell className="text-right">
                    <DeleteJobPaymentButton
                      transactionId={payment.id}
                      label={`${formatMoney(Number(payment.amount), payment.currency)} (${payment.account?.name ?? "cuenta"})`}
                    />
                  </TableCell>
```

- [ ] **Step 3: Verificar y commitear** — `npx tsc --noEmit && npx eslint src && npx vitest run`.

```bash
git add src/components/jobs/delete-job-payment-button.tsx "src/app/(app)/trabajos/[id]/page.tsx"
git commit -m "feat: editar trabajo y borrar cobros desde la ficha"
```

---

### Task 8: Prueba manual con el usuario

- [ ] El usuario aplica `supabase/migrations/0011_editar_trabajos.sql`.
- [ ] Editar datos de un trabajo (descripción, cliente) → se ven en la ficha y en Finanzas la descripción del cobro.
- [ ] Editar repuestos: cambiar cantidad, quitar uno, agregar otro → el stock de cada artículo se ajusta con la diferencia; el aviso de stock tiene en cuenta lo ya descontado.
- [ ] Editar un trabajo importado → aparece "Insumos (importado del Excel)" con el monto; guardar sin cambios deja insumos y mano de obra iguales.
- [ ] Mano de obra manual se conserva al editar.
- [ ] Borrar un cobro → baja el saldo de la cuenta, el cobrado y la mano de obra; sube "Falta cobrar".
