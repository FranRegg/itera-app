# Estados de los trabajos — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trabajos con estado (En reparación / Listo para retirar / Entregado), precio acordado opcional, cobros en varias partes desde la ficha y "Falta cobrar".

**Architecture:** La migración 0010 restringe `jobs.status` a tres valores, agrega `agreed_price` y `labor_is_manual`, actualiza `fn_create_job` y crea `fn_add_job_payment` (ingreso + total + mano de obra en una transacción). La lógica pura (`job-status.ts`, validaciones) tiene tests; servicio y server actions la usan; la ficha suma controles cliente para estado, precio acordado y cobros; la lista filtra por estado y resume lo pendiente.

**Tech Stack:** Next.js 16 App Router (server actions, `searchParams` como Promise), React 19, Supabase (Postgres + RPC), vitest, shadcn/ui.

**Spec:** `docs/superpowers/specs/2026-12-02-estados-trabajos-design.md`

**Convenciones del repo:** dentro de `src/lib` los imports de valores entre archivos de lib son relativos (vitest no resuelve `@/` para valores; `import type` con `@/` sí funciona). Verificación: `npx vitest run`, `npx tsc --noEmit`, `npx eslint src`. Commits terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

---

## Archivos

- Create `supabase/migrations/0010_estados_trabajos.sql` — estados, columnas, funciones.
- Modify `src/lib/supabase/types.ts` — `JobStatus` y campos nuevos de `Job`.
- Create `src/lib/jobs/job-status.ts` (+ test) — etiquetas, filtro, saldo, resumen.
- Modify `src/lib/jobs/job-input.ts` (+ test) — estado, precio acordado, `labor_is_manual`.
- Modify `src/lib/jobs/job-payments.ts` (+ test) — `validateAddPayment`.
- Modify `src/lib/services/jobs.ts` — filtro por estado, resumen, cobro, estado, precio.
- Modify `src/app/(app)/trabajos/actions.ts` — tres actions nuevas.
- Create `src/components/jobs/job-status-badge.tsx`, `job-status-control.tsx`, `agreed-price-form.tsx`, `add-job-payment-dialog.tsx`.
- Modify `src/components/jobs/new-job-form.tsx` — estado y precio acordado.
- Modify `src/app/(app)/trabajos/[id]/page.tsx` — ficha.
- Modify `src/app/(app)/trabajos/page.tsx` — lista.

---

### Task 1: Migración 0010 y tipos

**Files:**
- Create: `supabase/migrations/0010_estados_trabajos.sql`
- Modify: `src/lib/supabase/types.ts`

- [ ] **Step 1: Escribir la migración**

```sql
-- Estados de los trabajos: en reparación, listo para retirar y entregado.
-- Precio acordado opcional y cobros en varias partes (fn_add_job_payment).

update public.jobs set status = 'delivered' where status not in ('in_progress', 'ready', 'delivered');

alter table public.jobs drop constraint if exists jobs_status_check;
alter table public.jobs
  add constraint jobs_status_check check (status in ('in_progress', 'ready', 'delivered'));
alter table public.jobs alter column status set default 'in_progress';

alter table public.jobs add column agreed_price numeric check (agreed_price >= 0);
alter table public.jobs add column labor_is_manual boolean not null default false;

-- fn_create_job: ahora lee status, agreed_price y labor_is_manual de p_job.
create or replace function public.fn_create_job(p_job jsonb, p_parts jsonb, p_costs jsonb, p_payments jsonb)
returns uuid
language plpgsql
security invoker
as $$
declare
  v_job_id uuid;
  v_part jsonb;
  v_cost jsonb;
  v_pay jsonb;
  v_currency text;
  v_date date := (p_job ->> 'job_date')::date;
  v_description text := p_job ->> 'description';
begin
  insert into public.jobs (
    job_date, description, client_name, city, notes,
    dolar_compra_rate, dolar_venta_rate,
    total_charged, labor_price, historical_materials_cost,
    currency, status, agreed_price, labor_is_manual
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
    coalesce(p_job ->> 'status', 'in_progress'),
    (p_job ->> 'agreed_price')::numeric,
    coalesce((p_job ->> 'labor_is_manual')::boolean, false)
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

  for v_pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    select currency into v_currency from public.accounts where id = (v_pay ->> 'account_id')::uuid;
    if not found then
      raise exception 'Cuenta de cobro inexistente';
    end if;

    insert into public.transactions (account_id, direction, amount, currency, exchange_rate, category, description, job_id, tx_date)
    values (
      (v_pay ->> 'account_id')::uuid,
      'in',
      (v_pay ->> 'amount')::numeric,
      v_currency,
      case when v_currency = 'USD' then (v_pay ->> 'exchange_rate')::numeric else 1 end,
      'trabajo',
      'Trabajo: ' || v_description,
      v_job_id,
      v_date
    );
  end loop;

  return v_job_id;
end;
$$;

-- Cobro posterior: ingreso en la cuenta + total cobrado + mano de obra (si no es manual).
-- En el UPDATE, total_charged del lado derecho es el valor anterior.
create function public.fn_add_job_payment(
  p_job_id uuid,
  p_account_id uuid,
  p_amount numeric,
  p_exchange_rate numeric,
  p_date date
)
returns void
language plpgsql
security invoker
as $$
declare
  v_currency text;
  v_description text;
  v_rate numeric;
  v_ars numeric;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'El monto tiene que ser mayor a 0';
  end if;

  select currency into v_currency from public.accounts where id = p_account_id;
  if not found then
    raise exception 'Cuenta de cobro inexistente';
  end if;

  v_rate := case when v_currency = 'USD' then p_exchange_rate else 1 end;
  if v_rate is null or v_rate <= 0 then
    raise exception 'Falta la cotización del dólar';
  end if;

  select description into v_description from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'Trabajo no encontrado';
  end if;

  insert into public.transactions (account_id, direction, amount, currency, exchange_rate, category, description, job_id, tx_date)
  values (p_account_id, 'in', p_amount, v_currency, v_rate, 'trabajo',
          'Trabajo: ' || coalesce(v_description, ''), p_job_id, p_date);

  v_ars := round(p_amount * v_rate, 2);

  update public.jobs
  set total_charged = total_charged + v_ars,
      labor_price = case
        when labor_is_manual then labor_price
        else total_charged + v_ars - coalesce(historical_materials_cost, 0)
      end
  where id = p_job_id;
end;
$$;
```

- [ ] **Step 2: Actualizar los tipos**

En `src/lib/supabase/types.ts` reemplazar:

```ts
export type JobStatus = "pending" | "in_progress" | "done" | "delivered" | "cancelled";
```

por:

```ts
export type JobStatus = "in_progress" | "ready" | "delivered";
```

y en `Job`, después de `historical_materials_cost: number | null;`, agregar:

```ts
  agreed_price: number | null;
  labor_is_manual: boolean;
```

- [ ] **Step 3: Verificar y commitear**

Run: `npx tsc --noEmit` → sin errores (el import de Excel usa `"delivered"`, que sigue existiendo).

```bash
git add supabase/migrations/0010_estados_trabajos.sql src/lib/supabase/types.ts
git commit -m "feat: migración de estados de trabajos y cobros en partes"
```

---

### Task 2: `job-status.ts`

**Files:**
- Create: `src/lib/jobs/job-status.ts`
- Test: `src/lib/jobs/job-status.test.ts`

- [ ] **Step 1: Test que falla**

```ts
import { describe, expect, it } from "vitest";
import {
  isJobStatus,
  jobStatusLabel,
  parseJobFilter,
  pendingBalance,
  summarizeOpenJobs,
} from "./job-status";

describe("estados", () => {
  it("etiquetas y validación", () => {
    expect(jobStatusLabel("in_progress")).toBe("En reparación");
    expect(jobStatusLabel("ready")).toBe("Listo para retirar");
    expect(jobStatusLabel("delivered")).toBe("Entregado");
    expect(isJobStatus("ready")).toBe(true);
    expect(isJobStatus("cancelled")).toBe(false);
    expect(isJobStatus(undefined)).toBe(false);
  });

  it("filtro de la lista", () => {
    expect(parseJobFilter("en-curso")).toBe("open");
    expect(parseJobFilter("entregados")).toBe("delivered");
    expect(parseJobFilter(undefined)).toBe("all");
    expect(parseJobFilter("cualquiera")).toBe("all");
  });
});

describe("pendingBalance", () => {
  it("sin precio acordado no hay saldo", () => {
    expect(pendingBalance(null, 5000)).toBeNull();
  });

  it("precio menos lo cobrado, nunca negativo", () => {
    expect(pendingBalance(50000, 20000)).toBe(30000);
    expect(pendingBalance(50000, 60000)).toBe(0);
    expect(pendingBalance(100.1, 0.05)).toBe(100.05);
  });
});

describe("summarizeOpenJobs", () => {
  it("cuenta los trabajos en curso y suma lo que falta cobrar", () => {
    expect(
      summarizeOpenJobs([
        { status: "in_progress", agreed_price: 50000, total_charged: 10000 },
        { status: "in_progress", agreed_price: null, total_charged: 0 },
        { status: "ready", agreed_price: 30000, total_charged: 30000 },
        { status: "delivered", agreed_price: 90000, total_charged: 0 },
      ])
    ).toEqual({ inProgress: 2, ready: 1, pendingArs: 40000 });
  });
});
```

- [ ] **Step 2: Correr y ver que falla**

Run: `npx vitest run src/lib/jobs/job-status.test.ts` → FAIL "Cannot find module './job-status'".

- [ ] **Step 3: Implementación**

```ts
import type { JobStatus } from "@/lib/supabase/types";

export const JOB_STATUSES: JobStatus[] = ["in_progress", "ready", "delivered"];

/** Estados "en curso": todavía no se entregó. */
export const OPEN_STATUSES: JobStatus[] = ["in_progress", "ready"];

const LABELS: Record<JobStatus, string> = {
  in_progress: "En reparación",
  ready: "Listo para retirar",
  delivered: "Entregado",
};

export function jobStatusLabel(status: JobStatus): string {
  return LABELS[status];
}

export function isJobStatus(value: unknown): value is JobStatus {
  return typeof value === "string" && (JOB_STATUSES as string[]).includes(value);
}

export type JobFilter = "all" | "open" | "delivered";

/** Valor del parámetro `estado` de la lista → filtro. */
export function parseJobFilter(value: string | undefined): JobFilter {
  if (value === "en-curso") return "open";
  if (value === "entregados") return "delivered";
  return "all";
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Lo que falta cobrar; null si no hay precio acordado. Nunca negativo. */
export function pendingBalance(agreedPrice: number | null, totalCharged: number): number | null {
  if (agreedPrice === null) return null;
  return Math.max(0, round2(agreedPrice - totalCharged));
}

/** Resumen de los trabajos en curso para la lista. */
export function summarizeOpenJobs(
  jobs: { status: JobStatus; agreed_price: number | null; total_charged: number }[]
): { inProgress: number; ready: number; pendingArs: number } {
  let inProgress = 0;
  let ready = 0;
  let pendingArs = 0;
  for (const job of jobs) {
    if (job.status === "delivered") continue;
    if (job.status === "in_progress") inProgress++;
    else ready++;
    pendingArs += pendingBalance(job.agreed_price, job.total_charged) ?? 0;
  }
  return { inProgress, ready, pendingArs: round2(pendingArs) };
}
```

- [ ] **Step 4: Correr y ver que pasa**

Run: `npx vitest run src/lib/jobs/job-status.test.ts` → 5 passed.

- [ ] **Step 5: Commit**

```bash
git add src/lib/jobs/job-status.ts src/lib/jobs/job-status.test.ts
git commit -m "feat: estados de trabajo, saldo pendiente y resumen"
```

---

### Task 3: Estado y precio acordado en `validateJobInput`

**Files:**
- Modify: `src/lib/jobs/job-input.ts`
- Test: `src/lib/jobs/job-input.test.ts`

- [ ] **Step 1: Actualizar los tests**

En `job-input.test.ts`, agregar al objeto `base` (después de `payments: [...]`):

```ts
  status: "in_progress",
  agreedPrice: null,
```

En el test "un trabajo mínimo es válido y arma el payload", el `toEqual` de `result.payload.job` pasa a terminar con:

```ts
      historical_materials_cost: 0,
      status: "in_progress",
      agreed_price: null,
      labor_is_manual: false,
    });
```

Y agregar al final del `describe`:

```ts
  it("guarda estado, precio acordado y si la mano de obra es manual", () => {
    const result = validateJobInput(
      { ...base, status: "delivered", agreedPrice: 80000, manualLabor: 30000 },
      accounts
    );
    expect(result.ok && result.payload.job).toMatchObject({
      status: "delivered",
      agreed_price: 80000,
      labor_is_manual: true,
      labor_price: 30000,
    });
  });

  it("rechaza estado inválido y precio acordado negativo", () => {
    const result = validateJobInput(
      { ...base, status: "cancelled" as never, agreedPrice: -1 },
      accounts
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual(["Elegí el estado del trabajo.", "El precio acordado no puede ser negativo."]);
  });
```

- [ ] **Step 2: Correr y ver que falla**

Run: `npx vitest run src/lib/jobs/job-input.test.ts` → FAIL (falta `status` en el payload / errores distintos).

- [ ] **Step 3: Implementación**

En `job-input.ts`:

1. Imports: agregar `JobStatus` al `import type` de `@/lib/supabase/types` y `import { isJobStatus } from "./job-status";`.
2. En `JobFormInput`, después de `payments: JobPaymentInput[];`:

```ts
  status: JobStatus;
  agreedPrice: number | null;
```

3. En `JobPayload.job`, después de `historical_materials_cost: number;`:

```ts
    status: JobStatus;
    agreed_price: number | null;
    labor_is_manual: boolean;
```

4. En `validateJobInput`, justo después del bloque que valida `description` (`if (!description) errors.push(...)`):

```ts
  if (!isJobStatus(input.status)) errors.push("Elegí el estado del trabajo.");
  if (input.agreedPrice !== null && !isNonNegative(input.agreedPrice)) {
    errors.push("El precio acordado no puede ser negativo.");
  }
```

5. En el payload, después de `historical_materials_cost: totals.insumos,`:

```ts
        status: input.status,
        agreed_price: input.agreedPrice,
        labor_is_manual: input.manualLabor !== null,
```

- [ ] **Step 4: Correr y ver que pasa**

Run: `npx vitest run src/lib/jobs` → todos pasan. `npx tsc --noEmit` va a marcar `new-job-form.tsx` (le faltan `status` y `agreedPrice`): se arregla en la Task 6; no commitear todavía si se quiere tsc limpio, o commitear igual (los tests pasan).

- [ ] **Step 5: Commit**

```bash
git add src/lib/jobs/job-input.ts src/lib/jobs/job-input.test.ts
git commit -m "feat: estado y precio acordado al crear un trabajo"
```

---

### Task 4: `validateAddPayment`

**Files:**
- Modify: `src/lib/jobs/job-payments.ts`
- Test: `src/lib/jobs/job-payments.test.ts`

- [ ] **Step 1: Test que falla** (agregar al final del archivo de test, e importar `validateAddPayment` junto a los otros imports de `./job-payments`)

```ts
describe("validateAddPayment", () => {
  const accts = [
    { id: "ars", currency: "ARS" as const },
    { id: "usd", currency: "USD" as const },
  ];

  it("cobro en pesos válido", () => {
    expect(
      validateAddPayment({ accountId: "ars", amount: 20000, rate: null, date: "2026-12-02" }, accts)
    ).toEqual({
      ok: true,
      payment: { account_id: "ars", amount: 20000, exchange_rate: 1, tx_date: "2026-12-02" },
    });
  });

  it("cobro en dólares usa la cotización", () => {
    const result = validateAddPayment({ accountId: "usd", amount: 20, rate: 1300, date: "2026-12-02" }, accts);
    expect(result.ok && result.payment.exchange_rate).toBe(1300);
  });

  it("errores: cuenta, monto, cotización y fecha", () => {
    expect(validateAddPayment({ accountId: "x", amount: 0, rate: null, date: "" }, accts)).toEqual({
      ok: false,
      errors: ["Elegí una cuenta.", "El monto tiene que ser mayor a 0.", "La fecha es obligatoria."],
    });
    expect(validateAddPayment({ accountId: "usd", amount: 10, rate: null, date: "2026-12-02" }, accts)).toEqual({
      ok: false,
      errors: ["Cargá la cotización del dólar."],
    });
  });
});
```

- [ ] **Step 2: Correr y ver que falla**

Run: `npx vitest run src/lib/jobs/job-payments.test.ts` → FAIL (`validateAddPayment` no existe).

- [ ] **Step 3: Implementación** (agregar al final de `job-payments.ts`)

```ts
/** Cobro agregado desde la ficha del trabajo. */
export type AddPaymentInput = JobPaymentInput & { date: string };

/** Argumentos de fn_add_job_payment (sin el id del trabajo). */
export type AddPaymentPayload = { account_id: string; amount: number; exchange_rate: number; tx_date: string };

export function validateAddPayment(
  input: AddPaymentInput,
  accounts: PaymentAccount[]
): { ok: true; payment: AddPaymentPayload } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const account = accounts.find((a) => a.id === input.accountId);
  if (!account) errors.push("Elegí una cuenta.");
  const amountOk = input.amount !== null && Number.isFinite(input.amount) && input.amount > 0;
  if (!amountOk) errors.push("El monto tiene que ser mayor a 0.");
  if (account?.currency === "USD" && !(input.rate !== null && input.rate > 0)) {
    errors.push("Cargá la cotización del dólar.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) errors.push("La fecha es obligatoria.");
  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    payment: {
      account_id: input.accountId,
      amount: input.amount as number,
      exchange_rate: account?.currency === "USD" ? (input.rate as number) : 1,
      tx_date: input.date,
    },
  };
}
```

- [ ] **Step 4: Correr y ver que pasa**

Run: `npx vitest run src/lib/jobs/job-payments.test.ts` → todos pasan.

- [ ] **Step 5: Commit**

```bash
git add src/lib/jobs/job-payments.ts src/lib/jobs/job-payments.test.ts
git commit -m "feat: validación de cobros agregados desde la ficha"
```

---

### Task 5: Servicio y server actions

**Files:**
- Modify: `src/lib/services/jobs.ts`
- Modify: `src/app/(app)/trabajos/actions.ts`

- [ ] **Step 1: Servicio**

En `src/lib/services/jobs.ts`:

1. Imports: agregar `JobStatus` al `import type` de `@/lib/supabase/types`, y:

```ts
import type { AddPaymentPayload } from "@/lib/jobs/job-payments";
import { OPEN_STATUSES, summarizeOpenJobs, type JobFilter } from "@/lib/jobs/job-status";
```

2. `listJobs` recibe el filtro: cambiar la firma a

```ts
export async function listJobs(params?: { search?: string; city?: string; status?: JobFilter }): Promise<Job[]> {
```

y antes de `const { data, error } = await query;` agregar:

```ts
  if (params?.status === "open") query = query.in("status", OPEN_STATUSES);
  if (params?.status === "delivered") query = query.eq("status", "delivered");
```

3. `JobPaymentDetail` suma la fecha: agregar `tx_date: string;` y en `getJob` cambiar `payments:transactions(id, amount, currency, exchange_rate, account:accounts(name))` por `payments:transactions(id, amount, currency, exchange_rate, tx_date, account:accounts(name))`.

4. Agregar al final del archivo:

```ts
/** Cantidad de trabajos en curso y lo que falta cobrar de ellos. */
export async function openJobsSummary(): Promise<{ inProgress: number; ready: number; pendingArs: number }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("jobs")
    .select("status, agreed_price, total_charged")
    .in("status", OPEN_STATUSES);
  if (error) throw error;
  return summarizeOpenJobs(
    data.map((j) => ({
      status: j.status as JobStatus,
      agreed_price: j.agreed_price === null ? null : Number(j.agreed_price),
      total_charged: Number(j.total_charged),
    }))
  );
}

/** Agrega un cobro: ingreso en la cuenta, total cobrado y mano de obra (en la base). */
export async function addJobPayment(jobId: string, payment: AddPaymentPayload): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_add_job_payment", {
    p_job_id: jobId,
    p_account_id: payment.account_id,
    p_amount: payment.amount,
    p_exchange_rate: payment.exchange_rate,
    p_date: payment.tx_date,
  });
  if (error) throw error;
}

export async function updateJobStatus(jobId: string, status: JobStatus): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.from("jobs").update({ status }).eq("id", jobId);
  if (error) throw error;
}

export async function updateAgreedPrice(jobId: string, agreedPrice: number | null): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.from("jobs").update({ agreed_price: agreedPrice }).eq("id", jobId);
  if (error) throw error;
}
```

- [ ] **Step 2: Server actions**

En `src/app/(app)/trabajos/actions.ts`, cambiar el import del servicio y agregar imports:

```ts
import {
  addJobPayment,
  createJob,
  deleteJob,
  updateAgreedPrice,
  updateJobStatus,
} from "@/lib/services/jobs";
import { validateAddPayment, type AddPaymentInput } from "@/lib/jobs/job-payments";
import { isJobStatus } from "@/lib/jobs/job-status";
import type { JobStatus } from "@/lib/supabase/types";
```

y agregar al final:

```ts
function revalidateJob(id: string) {
  revalidatePath("/trabajos");
  revalidatePath(`/trabajos/${id}`);
}

export async function addJobPaymentAction(jobId: string, input: AddPaymentInput): Promise<{ errors: string[] }> {
  const accounts = await listAccounts();
  const result = validateAddPayment(input, accounts);
  if (!result.ok) return { errors: result.errors };
  try {
    await addJobPayment(jobId, result.payment);
  } catch (err) {
    console.error("[trabajos] no se pudo agregar el cobro:", err);
    return { errors: ["No se pudo guardar el cobro. Probá de nuevo."] };
  }
  revalidateJob(jobId);
  revalidatePath("/finanzas");
  return { errors: [] };
}

export async function setJobStatusAction(jobId: string, status: JobStatus): Promise<{ errors: string[] }> {
  if (!isJobStatus(status)) return { errors: ["Estado inválido."] };
  try {
    await updateJobStatus(jobId, status);
  } catch (err) {
    console.error("[trabajos] no se pudo cambiar el estado:", err);
    return { errors: ["No se pudo cambiar el estado. Probá de nuevo."] };
  }
  revalidateJob(jobId);
  return { errors: [] };
}

export async function setAgreedPriceAction(jobId: string, agreedPrice: number | null): Promise<{ errors: string[] }> {
  if (agreedPrice !== null && !(Number.isFinite(agreedPrice) && agreedPrice >= 0)) {
    return { errors: ["El precio acordado no puede ser negativo."] };
  }
  try {
    await updateAgreedPrice(jobId, agreedPrice);
  } catch (err) {
    console.error("[trabajos] no se pudo guardar el precio acordado:", err);
    return { errors: ["No se pudo guardar el precio. Probá de nuevo."] };
  }
  revalidateJob(jobId);
  return { errors: [] };
}
```

- [ ] **Step 3: Verificar y commitear**

Run: `npx eslint src/lib/services src/app` → sin errores. (tsc sigue marcando `new-job-form.tsx` hasta la Task 6.)

```bash
git add src/lib/services/jobs.ts "src/app/(app)/trabajos/actions.ts"
git commit -m "feat: servicio y acciones para estado, precio acordado y cobros"
```

---

### Task 6: Formulario de nuevo trabajo

**Files:**
- Modify: `src/components/jobs/new-job-form.tsx`

- [ ] **Step 1: Cambios**

1. Imports: agregar `import { JOB_STATUSES, jobStatusLabel } from "@/lib/jobs/job-status";` y `JobStatus` al `import type` de `@/lib/supabase/types`.
2. Estado nuevo, después de `const [notes, setNotes] = useState("");`:

```tsx
  const [status, setStatus] = useState<JobStatus>("in_progress");
  const [agreedPrice, setAgreedPrice] = useState<number | null>(null);
```

3. Los cobros arrancan vacíos: reemplazar el `useState<PaymentRow[]>(() => [ ... ])` por `useState<PaymentRow[]>([]);`.
4. En `buildInput()`, después de `payments: paymentInputs,` agregar `status,` y `agreedPrice,`.
5. En la card "Datos", antes del bloque de `notes` (`<div className="space-y-2 sm:col-span-2">` con `Label htmlFor="notes"`), agregar:

```tsx
          <div className="space-y-2">
            <Label htmlFor="status">Estado</Label>
            <select
              id="status"
              className={`${selectClass} w-full`}
              value={status}
              onChange={(e) => setStatus(e.target.value as JobStatus)}
            >
              {JOB_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {jobStatusLabel(s)}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="agreed_price">Precio acordado ($, opcional)</Label>
            <Input
              id="agreed_price"
              type="number"
              min="0"
              step="any"
              onWheel={blurOnWheel}
              value={agreedPrice ?? ""}
              onChange={(e) => setAgreedPrice(toNumber(e.target.value))}
            />
          </div>
```

6. Texto de "sin cobros": reemplazar `Sin cobros: el trabajo se guarda con total $0.` por `Sin cobros por ahora: se pueden agregar después desde la ficha del trabajo.`

- [ ] **Step 2: Verificar y commitear**

Run: `npx tsc --noEmit && npx eslint src && npx vitest run` → todo limpio.

```bash
git add src/components/jobs/new-job-form.tsx
git commit -m "feat: estado y precio acordado en el formulario de trabajo"
```

---

### Task 7: Componentes de la ficha

**Files:**
- Create: `src/components/jobs/job-status-badge.tsx`
- Create: `src/components/jobs/job-status-control.tsx`
- Create: `src/components/jobs/agreed-price-form.tsx`
- Create: `src/components/jobs/add-job-payment-dialog.tsx`

- [ ] **Step 1: `job-status-badge.tsx`** (sin "use client": sirve en server y client)

```tsx
import { Badge } from "@/components/ui/badge";
import { jobStatusLabel } from "@/lib/jobs/job-status";
import type { JobStatus } from "@/lib/supabase/types";

const COLORS: Record<JobStatus, string> = {
  in_progress: "border-amber-300 bg-amber-50 text-amber-800",
  ready: "border-sky-300 bg-sky-50 text-sky-800",
  delivered: "border-border bg-muted text-muted-foreground",
};

export function JobStatusBadge({ status }: { status: JobStatus }) {
  return (
    <Badge variant="outline" className={COLORS[status]}>
      {jobStatusLabel(status)}
    </Badge>
  );
}
```

- [ ] **Step 2: `job-status-control.tsx`**

```tsx
"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { JOB_STATUSES, jobStatusLabel } from "@/lib/jobs/job-status";
import { setJobStatusAction } from "@/app/(app)/trabajos/actions";
import { formatMoney } from "@/lib/finance/format";
import type { JobStatus } from "@/lib/supabase/types";

/** Botones para pasar el trabajo a otro estado; avisa si se entrega con saldo pendiente. */
export function JobStatusControl({
  jobId,
  status,
  pending,
}: {
  jobId: string;
  status: JobStatus;
  pending: number | null;
}) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, startTransition] = useTransition();

  function change(next: JobStatus) {
    startTransition(async () => {
      setError(null);
      const result = await setJobStatusAction(jobId, next);
      if (result.errors.length > 0) setError(result.errors[0]);
      setConfirming(false);
    });
  }

  function request(next: JobStatus) {
    if (next === "delivered" && pending !== null && pending > 0) setConfirming(true);
    else change(next);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {JOB_STATUSES.filter((s) => s !== status).map((s) => (
          <Button key={s} variant="outline" size="sm" disabled={saving} onClick={() => request(s)}>
            Pasar a {jobStatusLabel(s)}
          </Button>
        ))}
      </div>
      {confirming && pending !== null && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
          <span>Falta cobrar {formatMoney(pending, "ARS")}. ¿Marcarlo como entregado igual?</span>
          <Button size="sm" disabled={saving} onClick={() => change("delivered")}>
            Sí, entregar
          </Button>
          <Button size="sm" variant="ghost" disabled={saving} onClick={() => setConfirming(false)}>
            No
          </Button>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
```

- [ ] **Step 3: `agreed-price-form.tsx`**

```tsx
"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setAgreedPriceAction } from "@/app/(app)/trabajos/actions";
import { formatMoney } from "@/lib/finance/format";
import { blurOnWheel } from "@/lib/blur-on-wheel";

export function AgreedPriceForm({ jobId, agreedPrice }: { jobId: string; agreedPrice: number | null }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(agreedPrice === null ? "" : String(agreedPrice));
  const [error, setError] = useState<string | null>(null);
  const [saving, startTransition] = useTransition();

  function save() {
    const parsed = value.trim() === "" ? null : Number(value);
    startTransition(async () => {
      setError(null);
      const result = await setAgreedPriceAction(jobId, parsed);
      if (result.errors.length > 0) setError(result.errors[0]);
      else setEditing(false);
    });
  }

  if (!editing) {
    return (
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold">
          {agreedPrice === null ? "—" : formatMoney(agreedPrice, "ARS")}
        </span>
        <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setEditing(true)}>
          {agreedPrice === null ? "Cargar" : "Editar"}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div className="flex gap-2">
        <Input
          type="number"
          min="0"
          step="any"
          className="w-36"
          autoFocus
          onWheel={blurOnWheel}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <Button size="sm" disabled={saving} onClick={save}>
          Guardar
        </Button>
        <Button size="sm" variant="ghost" disabled={saving} onClick={() => setEditing(false)}>
          Cancelar
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
```

- [ ] **Step 4: `add-job-payment-dialog.tsx`**

```tsx
"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { addJobPaymentAction } from "@/app/(app)/trabajos/actions";
import { blurOnWheel } from "@/lib/blur-on-wheel";
import type { Currency } from "@/lib/supabase/types";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

function toNumber(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

export function AddJobPaymentDialog({
  jobId,
  accounts,
  defaultDate,
  defaultRate,
  suggestedAmount,
}: {
  jobId: string;
  accounts: { id: string; name: string; currency: Currency }[];
  defaultDate: string;
  defaultRate: number | null;
  suggestedAmount: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [amount, setAmount] = useState<number | null>(suggestedAmount);
  const [rate, setRate] = useState<number | null>(defaultRate);
  const [date, setDate] = useState(defaultDate);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, startTransition] = useTransition();
  const currency = accounts.find((a) => a.id === accountId)?.currency;

  function handleOpenChange(next: boolean) {
    if (saving) return;
    if (next) {
      setAmount(suggestedAmount);
      setErrors([]);
    }
    setOpen(next);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await addJobPaymentAction(jobId, {
        accountId,
        amount,
        rate: currency === "USD" ? rate : null,
        date,
      });
      if (result.errors.length > 0) setErrors(result.errors);
      else setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          + Agregar cobro
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Agregar cobro</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="payment_account">Cuenta</Label>
            <select
              id="payment_account"
              className={selectClass}
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="payment_amount">Monto ({currency ?? "—"})</Label>
              <Input
                id="payment_amount"
                type="number"
                min="0"
                step="any"
                onWheel={blurOnWheel}
                value={amount ?? ""}
                onChange={(e) => setAmount(toNumber(e.target.value))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="payment_date">Fecha</Label>
              <Input id="payment_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>
          {currency === "USD" && (
            <div className="space-y-1">
              <Label htmlFor="payment_rate">Cotización del dólar</Label>
              <Input
                id="payment_rate"
                type="number"
                min="0"
                step="any"
                onWheel={blurOnWheel}
                value={rate ?? ""}
                onChange={(e) => setRate(toNumber(e.target.value))}
              />
            </div>
          )}
          {errors.length > 0 && (
            <ul className="space-y-1 text-sm text-destructive">
              {errors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" disabled={saving} onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Guardando..." : "Guardar cobro"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 5: Verificar y commitear**

Run: `npx tsc --noEmit && npx eslint src/components/jobs` → limpio.

```bash
git add src/components/jobs/job-status-badge.tsx src/components/jobs/job-status-control.tsx src/components/jobs/agreed-price-form.tsx src/components/jobs/add-job-payment-dialog.tsx
git commit -m "feat: controles de estado, precio acordado y cobros del trabajo"
```

---

### Task 8: Ficha del trabajo

**Files:**
- Modify: `src/app/(app)/trabajos/[id]/page.tsx`

- [ ] **Step 1: Cambios**

1. Imports nuevos:

```tsx
import { listAccounts } from "@/lib/services/finance";
import { todayInArgentina } from "@/lib/dates";
import { pendingBalance } from "@/lib/jobs/job-status";
import { JobStatusBadge } from "@/components/jobs/job-status-badge";
import { JobStatusControl } from "@/components/jobs/job-status-control";
import { AgreedPriceForm } from "@/components/jobs/agreed-price-form";
import { AddJobPaymentDialog } from "@/components/jobs/add-job-payment-dialog";
```

2. Cargar trabajo y cuentas juntos; reemplazar `const job = await getJob(id);` por:

```tsx
  const [job, accounts] = await Promise.all([getJob(id), listAccounts()]);
```

y después de `const partsCount = ...` agregar:

```tsx
  const agreedPrice = job.agreed_price === null ? null : Number(job.agreed_price);
  const pending = pendingBalance(agreedPrice, Number(job.total_charged));
```

3. En el encabezado, a continuación del `<h1>`, agregar el badge, y debajo del `<p>` de fecha/cliente el control:

```tsx
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <JobStatusBadge status={job.status} />
          </div>
```

y justo después del `</div>` que cierra el bloque de encabezado (antes de `{job.notes && ...}`):

```tsx
      <JobStatusControl jobId={job.id} status={job.status} pending={pending} />
```

4. Reemplazar la grilla de 3 cards (Total cobrado / Insumos / Mano de obra) por dos grillas:

```tsx
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Precio acordado</div>
            <AgreedPriceForm jobId={job.id} agreedPrice={agreedPrice} />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Cobrado</div>
            <div className="text-2xl font-semibold">{money(job.total_charged)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Falta cobrar</div>
            <div className={`text-2xl font-semibold ${pending ? "text-amber-700" : ""}`}>
              {pending === null ? "—" : money(pending)}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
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
```

5. Card "Cobros": el header pasa a tener el botón, y la tabla una columna Fecha:

```tsx
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>Cobros</CardTitle>
          <AddJobPaymentDialog
            jobId={job.id}
            accounts={accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
            defaultDate={todayInArgentina()}
            defaultRate={job.dolar_compra_rate === null ? null : Number(job.dolar_compra_rate)}
            suggestedAmount={pending && pending > 0 ? pending : null}
          />
        </CardHeader>
```

En la tabla: agregar `<TableHead>Fecha</TableHead>` como primera columna, `colSpan={4}` en la fila vacía, y en cada fila como primera celda `<TableCell className="whitespace-nowrap text-sm">{formatDate(payment.tx_date)}</TableCell>`.

- [ ] **Step 2: Verificar y commitear**

Run: `npx tsc --noEmit && npx eslint src && npx vitest run` → limpio.

```bash
git add "src/app/(app)/trabajos/[id]/page.tsx"
git commit -m "feat: ficha del trabajo con estado, saldo y cobros"
```

---

### Task 9: Lista de trabajos

**Files:**
- Modify: `src/app/(app)/trabajos/page.tsx`

- [ ] **Step 1: Cambios**

1. Imports:

```tsx
import { listJobCities, listJobs, openJobsSummary } from "@/lib/services/jobs";
import { parseJobFilter, pendingBalance } from "@/lib/jobs/job-status";
import { JobStatusBadge } from "@/components/jobs/job-status-badge";
```

2. `searchParams` suma `estado`:

```tsx
  searchParams: Promise<{ q?: string; ciudad?: string; estado?: string }>;
}) {
  const { q, ciudad, estado } = await searchParams;
  const status = parseJobFilter(estado);
  const [jobs, cities, summary] = await Promise.all([
    listJobs({ search: q, city: ciudad || undefined, status }),
    listJobCities(),
    openJobsSummary(),
  ]);
```

y `const filtered = Boolean(q || ciudad || status !== "all");`.

3. Debajo del `<p>` del encabezado (totales), agregar:

```tsx
          <p className="text-sm">
            En reparación: <span className="font-medium">{summary.inProgress}</span>
            {" · "}Listos para retirar: <span className="font-medium">{summary.ready}</span>
            {summary.pendingArs > 0 && (
              <>
                {" · "}Falta cobrar: <span className="font-medium text-amber-700">{money(summary.pendingArs)}</span>
              </>
            )}
          </p>
```

4. En el formulario de filtros, después del select de ciudad:

```tsx
            <select
              name="estado"
              defaultValue={estado ?? ""}
              className="h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Todos los estados</option>
              <option value="en-curso">En curso</option>
              <option value="entregados">Entregados</option>
            </select>
```

5. Tabla: agregar `<TableHead>Estado</TableHead>` después de `<TableHead>Trabajo</TableHead>`; `colSpan={10}` en la fila vacía; después de la celda del trabajo:

```tsx
                  <TableCell>
                    <JobStatusBadge status={job.status} />
                  </TableCell>
```

y la celda del total pasa a mostrar el saldo:

```tsx
                  <TableCell className="text-right font-medium whitespace-nowrap">
                    {money(job.total_charged)}
                    {(() => {
                      const pending = pendingBalance(
                        job.agreed_price === null ? null : Number(job.agreed_price),
                        Number(job.total_charged)
                      );
                      return pending ? (
                        <div className="text-xs font-normal text-amber-700">Falta {money(pending)}</div>
                      ) : null;
                    })()}
                  </TableCell>
```

- [ ] **Step 2: Verificar y commitear**

Run: `npx tsc --noEmit && npx eslint src && npx vitest run` → limpio.

```bash
git add "src/app/(app)/trabajos/page.tsx"
git commit -m "feat: lista de trabajos con estado, filtro y saldo pendiente"
```

---

### Task 10: Prueba manual con el usuario

- [ ] El usuario aplica `supabase/migrations/0010_estados_trabajos.sql` en el SQL Editor.
- [ ] Crear un trabajo "En reparación" con precio acordado y una seña → la ficha muestra Falta cobrar; Finanzas muestra el ingreso.
- [ ] Agregar un cobro desde la ficha (en pesos y uno en dólares) → cobrado, mano de obra y saldo se actualizan.
- [ ] Pasar a "Listo para retirar", luego a "Entregado" con saldo → aparece el aviso; confirmar.
- [ ] Crear un trabajo directo como "Entregado" con cobros (como hoy).
- [ ] Lista: etiquetas, filtro En curso / Entregados y resumen; los trabajos importados siguen como Entregados con su total.
- [ ] Borrar un trabajo con cobros → desaparecen sus ingresos de Finanzas.
