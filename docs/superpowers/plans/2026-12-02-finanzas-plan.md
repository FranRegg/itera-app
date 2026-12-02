# Finanzas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pantalla `/finanzas` con saldos por cuenta, ingresos/egresos, transferencias, compra/venta de dólares, ajuste de saldo y lista de movimientos; y cobros por cuenta dentro del formulario de trabajo.

**Architecture:** Las filas de `transactions` se arman y validan en funciones puras (`src/lib/finance/movements.ts`, `src/lib/jobs/job-payments.ts`) usadas por los formularios y otra vez por las server actions. Los saldos los mantiene el trigger existente `trg_transactions_apply`. Transferencias y compras/ventas de dólares son un único insert de dos filas con `transfer_group_id`. Los cobros de trabajos se insertan dentro de `fn_create_job` (atómico) y se borran en `fn_delete_job`.

**Tech Stack:** Next.js 16 (App Router, server actions), React 19, Supabase (Postgres + RLS), Tailwind + shadcn/ui, vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-finanzas-design.md`

**Notas para quien implemente:**
- Las migraciones las aplica **el usuario** en el SQL Editor de Supabase. Después de la Task 1 hay que pedírselo; no bloquea el código, sí la prueba manual (Task 10).
- vitest no resuelve el alias `@/` en imports de valor: dentro de `src/lib/` importar con rutas relativas. `import type` desde `@/...` sí funciona.
- Verificación: `npx vitest run`, `npx tsc --noEmit`, `npx eslint src`.
- Commits terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Rama: `finanzas` (ya creada, con el spec commiteado).

## Mapa de archivos

| Archivo | Acción | Responsabilidad |
|---|---|---|
| `supabase/migrations/0007_finanzas.sql` | Crear | Cuentas iniciales; `fn_create_job` con cobros; `fn_delete_job` borra cobros |
| `src/lib/supabase/types.ts` | Modificar | `Account`, `Transaction` |
| `src/lib/dates.ts` (+ test) | Crear | `todayInArgentina`, `monthRange` |
| `src/app/(app)/trabajos/nuevo/page.tsx` | Modificar | Usar `todayInArgentina` compartido; pasar cuentas al formulario |
| `src/lib/finance/categories.ts` (+ test) | Crear | Categorías fijas |
| `src/lib/finance/format.ts` | Crear | `formatMoney` |
| `src/lib/finance/movements.ts` (+ test) | Crear | Armar/validar filas de cada acción; totales del período |
| `src/lib/jobs/job-payments.ts` (+ test) | Crear | Total en pesos de los cobros y su validación |
| `src/lib/jobs/job-input.ts` (+ test) | Modificar | Total desde los cobros; `payments` en el payload |
| `src/lib/services/jobs.ts` | Modificar | `p_payments`; `getJob` trae cobros |
| `src/app/(app)/trabajos/actions.ts` | Modificar | Valida con las cuentas |
| `src/components/jobs/new-job-form.tsx` | Modificar | Sección Cobros |
| `src/app/(app)/trabajos/[id]/page.tsx` | Modificar | Tabla de cobros |
| `src/lib/services/finance.ts` | Crear | Cuentas, movimientos, insertar, borrar |
| `src/app/(app)/finanzas/actions.ts` | Crear | Server actions |
| `src/components/finanzas/finance-dialog.tsx` | Crear | Diálogo + estado de envío + campos compartidos |
| `src/components/finanzas/movement-dialog.tsx` | Crear | Ingreso / Egreso |
| `src/components/finanzas/transfer-dialog.tsx` | Crear | Transferencia |
| `src/components/finanzas/dollar-trade-dialog.tsx` | Crear | Comprar / vender dólares |
| `src/components/finanzas/adjust-balance-dialog.tsx` | Crear | Ajustar saldo |
| `src/components/finanzas/delete-transaction-button.tsx` | Crear | Borrar movimiento |
| `src/app/(app)/finanzas/page.tsx` | Reemplazar | Saldos, acciones, filtros, lista |

---

### Task 1: Migración y tipos

**Files:**
- Create: `supabase/migrations/0007_finanzas.sql`
- Modify: `src/lib/supabase/types.ts` (agregar al final)

- [ ] **Step 1: Escribir la migración**

```sql
-- Finanzas: cuentas iniciales y cobros de trabajos como ingresos en una cuenta.

insert into public.accounts (name, kind, currency, sort_order)
select v.name, v.kind, v.currency, v.sort_order
from (values
  ('Efectivo pesos', 'efectivo', 'ARS', 1),
  ('Personal Pay', 'billetera', 'ARS', 2),
  ('Dólares billete', 'usd_billete', 'USD', 3)
) as v(name, kind, currency, sort_order)
where not exists (select 1 from public.accounts a where a.name = v.name);

-- fn_create_job suma p_payments: cada cobro es un ingreso en su cuenta.
-- La moneda sale de la cuenta (no del cliente); en ARS la cotización es 1.
drop function public.fn_create_job(jsonb, jsonb, jsonb);

create function public.fn_create_job(p_job jsonb, p_parts jsonb, p_costs jsonb, p_payments jsonb)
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

-- fn_delete_job además borra los cobros (la FK de transactions.job_id es
-- "on delete set null": si no se borran antes, quedarían sumando al saldo).
create or replace function public.fn_delete_job(p_job_id uuid)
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

  delete from public.transactions where job_id = p_job_id;
  delete from public.jobs where id = p_job_id;
end;
$$;
```

- [ ] **Step 2: Agregar los tipos al final de `src/lib/supabase/types.ts`**

```ts

export type AccountKind = "efectivo" | "billetera" | "banco" | "usd_billete";

export type Account = {
  id: string;
  name: string;
  kind: AccountKind;
  currency: Currency;
  balance: number;
  sort_order: number;
  created_at: string;
};

export type Transaction = {
  id: string;
  account_id: string;
  direction: "in" | "out";
  amount: number;
  currency: Currency;
  exchange_rate: number;
  category: string | null;
  description: string | null;
  job_id: string | null;
  invoice_id: string | null;
  transfer_group_id: string | null;
  tx_date: string;
  created_by: string | null;
  created_at: string;
};
```

- [ ] **Step 3: Verificar tipos**

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/0007_finanzas.sql src/lib/supabase/types.ts
git commit -m "feat: migración de Finanzas (cuentas y cobros de trabajos)"
```

- [ ] **Step 5: Pedirle al usuario que aplique `0007_finanzas.sql`** en el SQL Editor (no bloquea las Tasks 2–9).

---

### Task 2: Fechas compartidas (`dates`)

**Files:**
- Create: `src/lib/dates.ts`
- Test: `src/lib/dates.test.ts`
- Modify: `src/app/(app)/trabajos/nuevo/page.tsx`

- [ ] **Step 1: Escribir los tests**

```ts
import { describe, expect, it } from "vitest";
import { monthRange, todayInArgentina } from "./dates";

describe("monthRange", () => {
  it("devuelve del primer día del mes al primero del siguiente", () => {
    expect(monthRange("2026-11")).toEqual({ from: "2026-11-01", to: "2026-12-01" });
  });

  it("diciembre pasa al año siguiente", () => {
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2027-01-01" });
  });

  it("un mes inválido da null", () => {
    expect(monthRange("2026-13")).toBeNull();
    expect(monthRange("cualquier cosa")).toBeNull();
  });
});

describe("todayInArgentina", () => {
  it("tiene formato AAAA-MM-DD", () => {
    expect(todayInArgentina()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
```

- [ ] **Step 2: Correr y ver que fallen**

Run: `npx vitest run src/lib/dates.test.ts`
Expected: FAIL — `Cannot find module './dates'`.

- [ ] **Step 3: Implementar**

```ts
/** Fecha de hoy en Argentina como AAAA-MM-DD (lo que espera <input type="date">). */
export function todayInArgentina(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
}

/** "2026-12" → { from: "2026-12-01", to: "2027-01-01" } (to excluido). Null si es inválido. */
export function monthRange(month: string): { from: string; to: string } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;
  const year = Number(match[1]);
  const m = Number(match[2]);
  if (m < 1 || m > 12) return null;
  const next = m === 12 ? `${year + 1}-01` : `${year}-${String(m + 1).padStart(2, "0")}`;
  return { from: `${month}-01`, to: `${next}-01` };
}
```

- [ ] **Step 4: Correr y ver que pasen**

Run: `npx vitest run src/lib/dates.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Usarlo en la página de nuevo trabajo**

En `src/app/(app)/trabajos/nuevo/page.tsx`, borrar la función local:

```tsx
function todayInArgentina(): string {
  // en-CA formatea como AAAA-MM-DD, que es lo que espera <input type="date">.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
}

```

y agregar el import:

```tsx
import { todayInArgentina } from "@/lib/dates";
```

Run: `npx tsc --noEmit`
Expected: sin errores.

- [ ] **Step 6: Commit**

```bash
git add src/lib/dates.ts src/lib/dates.test.ts "src/app/(app)/trabajos/nuevo/page.tsx"
git commit -m "feat: helpers de fecha compartidos (hoy en Argentina, rango de un mes)"
```

---

### Task 3: Categorías y formato de montos

**Files:**
- Create: `src/lib/finance/categories.ts`
- Test: `src/lib/finance/categories.test.ts`
- Create: `src/lib/finance/format.ts`

- [ ] **Step 1: Escribir los tests**

```ts
import { describe, expect, it } from "vitest";
import { categoryLabel, isManualCategory, manualCategories } from "./categories";

describe("categorías", () => {
  it("los ingresos manuales no incluyen Trabajo ni Ajuste", () => {
    expect(manualCategories("in").map((c) => c.code)).toEqual(["venta", "aporte", "otro_ingreso"]);
  });

  it("los egresos manuales", () => {
    expect(manualCategories("out").map((c) => c.code)).toEqual([
      "compra_stock",
      "tercerizados",
      "retiro",
      "gastos_fijos",
      "publicidad",
      "otro_gasto",
    ]);
  });

  it("una categoría de egreso no vale para un ingreso", () => {
    expect(isManualCategory("retiro", "out")).toBe(true);
    expect(isManualCategory("retiro", "in")).toBe(false);
    expect(isManualCategory("trabajo", "in")).toBe(false);
  });

  it("devuelve la etiqueta, o null sin categoría", () => {
    expect(categoryLabel("gastos_fijos")).toBe("Gastos fijos (alquiler, servicios, internet)");
    expect(categoryLabel(null)).toBeNull();
  });
});
```

- [ ] **Step 2: Correr y ver que fallen**

Run: `npx vitest run src/lib/finance/categories.test.ts`
Expected: FAIL — `Cannot find module './categories'`.

- [ ] **Step 3: Implementar `categories.ts`**

```ts
export type Direction = "in" | "out";

export type FinanceCategory = {
  code: string;
  label: string;
  direction: Direction | "both";
  /** false = la usa solo el sistema (cobros de trabajos, ajustes), no se elige a mano. */
  manual: boolean;
};

export const CATEGORIES: FinanceCategory[] = [
  { code: "trabajo", label: "Trabajo", direction: "in", manual: false },
  { code: "venta", label: "Venta de equipos / accesorios", direction: "in", manual: true },
  { code: "aporte", label: "Aporte de socios", direction: "in", manual: true },
  { code: "otro_ingreso", label: "Otro ingreso", direction: "in", manual: true },
  { code: "compra_stock", label: "Compra de stock", direction: "out", manual: true },
  { code: "tercerizados", label: "Tercerizados", direction: "out", manual: true },
  { code: "retiro", label: "Retiro de socios", direction: "out", manual: true },
  { code: "gastos_fijos", label: "Gastos fijos (alquiler, servicios, internet)", direction: "out", manual: true },
  { code: "publicidad", label: "Publicidad", direction: "out", manual: true },
  { code: "otro_gasto", label: "Otro gasto", direction: "out", manual: true },
  { code: "ajuste", label: "Ajuste de saldo", direction: "both", manual: false },
];

export function manualCategories(direction: Direction): FinanceCategory[] {
  return CATEGORIES.filter((c) => c.manual && c.direction === direction);
}

export function isManualCategory(code: string, direction: Direction): boolean {
  return manualCategories(direction).some((c) => c.code === code);
}

export function categoryLabel(code: string | null): string | null {
  if (code === null) return null;
  return CATEGORIES.find((c) => c.code === code)?.label ?? code;
}
```

- [ ] **Step 4: Implementar `format.ts`**

```ts
import type { Currency } from "@/lib/supabase/types";

const arsFormatter = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});
const usdFormatter = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

export function formatMoney(amount: number, currency: Currency): string {
  return currency === "ARS" ? arsFormatter.format(amount) : `US$ ${usdFormatter.format(amount)}`;
}
```

- [ ] **Step 5: Correr los tests**

Run: `npx vitest run src/lib/finance`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add src/lib/finance
git commit -m "feat: categorías de movimientos y formato de montos"
```

---

### Task 4: Movimientos (`movements`)

**Files:**
- Create: `src/lib/finance/movements.ts`
- Test: `src/lib/finance/movements.test.ts`

- [ ] **Step 1: Escribir los tests**

```ts
import { describe, expect, it } from "vitest";
import {
  buildBalanceAdjustment,
  buildDollarTrade,
  buildMovement,
  buildTransfer,
  periodTotals,
} from "./movements";

const efectivo = { id: "efectivo", currency: "ARS" as const };
const pp = { id: "pp", currency: "ARS" as const };
const usd = { id: "usd", currency: "USD" as const };

describe("buildMovement", () => {
  it("arma un egreso en la moneda de la cuenta", () => {
    const result = buildMovement({
      account: efectivo,
      direction: "out",
      amount: 15000,
      category: "publicidad",
      date: "2026-12-02",
      description: " Instagram ",
    });
    expect(result).toEqual({
      ok: true,
      rows: [
        {
          account_id: "efectivo",
          direction: "out",
          amount: 15000,
          currency: "ARS",
          exchange_rate: 1,
          category: "publicidad",
          description: "Instagram",
          transfer_group_id: null,
          tx_date: "2026-12-02",
        },
      ],
    });
  });

  it("valida cuenta, monto, categoría del tipo y fecha", () => {
    const result = buildMovement({
      account: undefined,
      direction: "in",
      amount: 0,
      category: "retiro",
      date: "",
      description: "",
    });
    expect(result).toEqual({
      ok: false,
      errors: [
        "Elegí una cuenta.",
        "El monto tiene que ser mayor a 0.",
        "Elegí una categoría.",
        "La fecha es obligatoria.",
      ],
    });
  });
});

describe("buildTransfer", () => {
  it("arma salida y entrada con el mismo grupo", () => {
    const result = buildTransfer({
      from: efectivo,
      to: pp,
      amount: 20000,
      date: "2026-12-02",
      description: "",
      groupId: "g1",
    });
    expect(result.ok && result.rows).toEqual([
      {
        account_id: "efectivo",
        direction: "out",
        amount: 20000,
        currency: "ARS",
        exchange_rate: 1,
        category: null,
        description: "Transferencia",
        transfer_group_id: "g1",
        tx_date: "2026-12-02",
      },
      {
        account_id: "pp",
        direction: "in",
        amount: 20000,
        currency: "ARS",
        exchange_rate: 1,
        category: null,
        description: "Transferencia",
        transfer_group_id: "g1",
        tx_date: "2026-12-02",
      },
    ]);
  });

  it("rechaza la misma cuenta", () => {
    const result = buildTransfer({ from: pp, to: pp, amount: 1, date: "2026-12-02", description: "", groupId: "g" });
    expect(result).toEqual({ ok: false, errors: ["Elegí dos cuentas distintas."] });
  });

  it("rechaza monedas distintas", () => {
    const result = buildTransfer({ from: pp, to: usd, amount: 1, date: "2026-12-02", description: "", groupId: "g" });
    expect(result).toEqual({
      ok: false,
      errors: [
        "Las dos cuentas tienen que ser de la misma moneda. Para pasar de pesos a dólares usá Comprar / vender dólares.",
      ],
    });
  });
});

describe("buildDollarTrade", () => {
  it("comprar: salen pesos y entran dólares, con la cotización", () => {
    const result = buildDollarTrade({
      side: "buy",
      pesosAccount: efectivo,
      dollarsAccount: usd,
      usd: 100,
      ars: 125000,
      date: "2026-12-02",
      description: "",
      groupId: "g2",
    });
    expect(result.ok && result.rows.map((r) => [r.account_id, r.direction, r.amount, r.exchange_rate])).toEqual([
      ["efectivo", "out", 125000, 1250],
      ["usd", "in", 100, 1250],
    ]);
    expect(result.ok && result.rows[0].description).toBe("Compra de dólares");
  });

  it("vender: salen dólares y entran pesos", () => {
    const result = buildDollarTrade({
      side: "sell",
      pesosAccount: pp,
      dollarsAccount: usd,
      usd: 50,
      ars: 60000,
      date: "2026-12-02",
      description: "",
      groupId: "g3",
    });
    expect(result.ok && result.rows.map((r) => [r.account_id, r.direction, r.amount])).toEqual([
      ["usd", "out", 50],
      ["pp", "in", 60000],
    ]);
  });

  it("exige una cuenta en pesos y una en dólares, y los dos montos", () => {
    const result = buildDollarTrade({
      side: "buy",
      pesosAccount: usd,
      dollarsAccount: pp,
      usd: null,
      ars: 0,
      date: "2026-12-02",
      description: "",
      groupId: "g",
    });
    expect(result).toEqual({
      ok: false,
      errors: ["Elegí la cuenta en pesos.", "Elegí la cuenta en dólares.", "Cargá los dólares.", "Cargá los pesos."],
    });
  });
});

describe("buildBalanceAdjustment", () => {
  it("si sobra plata, registra un ingreso por la diferencia", () => {
    const result = buildBalanceAdjustment({
      account: { ...efectivo, balance: 10000 },
      counted: 12500,
      date: "2026-12-02",
    });
    expect(result.ok && result.rows).toEqual([
      {
        account_id: "efectivo",
        direction: "in",
        amount: 2500,
        currency: "ARS",
        exchange_rate: 1,
        category: "ajuste",
        description: "Ajuste por conteo",
        transfer_group_id: null,
        tx_date: "2026-12-02",
      },
    ]);
  });

  it("si falta plata, registra un egreso", () => {
    const result = buildBalanceAdjustment({ account: { ...usd, balance: 300 }, counted: 280, date: "2026-12-02" });
    expect(result.ok && result.rows.map((r) => [r.direction, r.amount])).toEqual([["out", 20]]);
  });

  it("si coincide, no registra nada", () => {
    const result = buildBalanceAdjustment({ account: { ...pp, balance: 5000 }, counted: 5000, date: "2026-12-02" });
    expect(result).toEqual({ ok: true, rows: [] });
  });

  it("exige el saldo contado", () => {
    const result = buildBalanceAdjustment({ account: { ...pp, balance: 0 }, counted: null, date: "2026-12-02" });
    expect(result).toEqual({ ok: false, errors: ["Cargá el saldo contado."] });
  });
});

describe("periodTotals", () => {
  it("suma ingresos y egresos por moneda sin contar transferencias", () => {
    const totals = periodTotals([
      { direction: "in", amount: 50000, currency: "ARS", transfer_group_id: null },
      { direction: "out", amount: 8000, currency: "ARS", transfer_group_id: null },
      { direction: "in", amount: 100, currency: "USD", transfer_group_id: null },
      { direction: "out", amount: 20000, currency: "ARS", transfer_group_id: "g" },
      { direction: "in", amount: 20000, currency: "ARS", transfer_group_id: "g" },
    ]);
    expect(totals).toEqual({ ARS: { in: 50000, out: 8000 }, USD: { in: 100, out: 0 } });
  });
});
```

- [ ] **Step 2: Correr y ver que fallen**

Run: `npx vitest run src/lib/finance/movements.test.ts`
Expected: FAIL — `Cannot find module './movements'`.

- [ ] **Step 3: Implementar**

```ts
import type { Currency } from "@/lib/supabase/types";
import { isManualCategory, type Direction } from "./categories";

export type { Direction };

export type AccountRef = { id: string; currency: Currency };

/** Una fila lista para insertar en `transactions`. */
export type TransactionRow = {
  account_id: string;
  direction: Direction;
  amount: number;
  currency: Currency;
  exchange_rate: number;
  category: string | null;
  description: string | null;
  transfer_group_id: string | null;
  tx_date: string;
};

export type BuildResult = { ok: true; rows: TransactionRow[] } | { ok: false; errors: string[] };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isPositive(n: number | null): n is number {
  return n !== null && Number.isFinite(n) && n > 0;
}

function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function buildMovement(input: {
  account: AccountRef | undefined;
  direction: Direction;
  amount: number | null;
  category: string;
  date: string;
  description: string;
}): BuildResult {
  const { account, amount } = input;
  const errors: string[] = [];
  if (!account) errors.push("Elegí una cuenta.");
  if (!isPositive(amount)) errors.push("El monto tiene que ser mayor a 0.");
  if (!isManualCategory(input.category, input.direction)) errors.push("Elegí una categoría.");
  if (!ISO_DATE.test(input.date)) errors.push("La fecha es obligatoria.");
  if (errors.length > 0 || !account || !isPositive(amount)) return { ok: false, errors };

  return {
    ok: true,
    rows: [
      {
        account_id: account.id,
        direction: input.direction,
        amount,
        currency: account.currency,
        exchange_rate: 1,
        category: input.category,
        description: textOrNull(input.description),
        transfer_group_id: null,
        tx_date: input.date,
      },
    ],
  };
}

/** Entre dos cuentas distintas de la misma moneda: una salida y una entrada. */
export function buildTransfer(input: {
  from: AccountRef | undefined;
  to: AccountRef | undefined;
  amount: number | null;
  date: string;
  description: string;
  groupId: string;
}): BuildResult {
  const { from, to, amount } = input;
  const errors: string[] = [];
  if (!from || !to) errors.push("Elegí las dos cuentas.");
  else if (from.id === to.id) errors.push("Elegí dos cuentas distintas.");
  else if (from.currency !== to.currency) {
    errors.push(
      "Las dos cuentas tienen que ser de la misma moneda. Para pasar de pesos a dólares usá Comprar / vender dólares."
    );
  }
  if (!isPositive(amount)) errors.push("El monto tiene que ser mayor a 0.");
  if (!ISO_DATE.test(input.date)) errors.push("La fecha es obligatoria.");
  if (errors.length > 0 || !from || !to || !isPositive(amount)) return { ok: false, errors };

  const base = {
    amount,
    currency: from.currency,
    exchange_rate: 1,
    category: null,
    description: textOrNull(input.description) ?? "Transferencia",
    transfer_group_id: input.groupId,
    tx_date: input.date,
  };
  return {
    ok: true,
    rows: [
      { ...base, account_id: from.id, direction: "out" },
      { ...base, account_id: to.id, direction: "in" },
    ],
  };
}

/**
 * Comprar dólares: salen pesos de la cuenta en pesos y entran dólares.
 * Vender: al revés. Las dos filas guardan la cotización = pesos ÷ dólares.
 */
export function buildDollarTrade(input: {
  side: "buy" | "sell";
  pesosAccount: AccountRef | undefined;
  dollarsAccount: AccountRef | undefined;
  usd: number | null;
  ars: number | null;
  date: string;
  description: string;
  groupId: string;
}): BuildResult {
  const { pesosAccount, dollarsAccount, usd, ars } = input;
  const errors: string[] = [];
  if (!pesosAccount || pesosAccount.currency !== "ARS") errors.push("Elegí la cuenta en pesos.");
  if (!dollarsAccount || dollarsAccount.currency !== "USD") errors.push("Elegí la cuenta en dólares.");
  if (!isPositive(usd)) errors.push("Cargá los dólares.");
  if (!isPositive(ars)) errors.push("Cargá los pesos.");
  if (!ISO_DATE.test(input.date)) errors.push("La fecha es obligatoria.");
  if (errors.length > 0 || !pesosAccount || !dollarsAccount || !isPositive(usd) || !isPositive(ars)) {
    return { ok: false, errors };
  }

  const rate = Math.round((ars / usd) * 10000) / 10000;
  const description =
    textOrNull(input.description) ?? (input.side === "buy" ? "Compra de dólares" : "Venta de dólares");
  const common = { exchange_rate: rate, category: null, description, transfer_group_id: input.groupId, tx_date: input.date };
  const pesosRow = { ...common, account_id: pesosAccount.id, amount: ars, currency: "ARS" as const };
  const dollarsRow = { ...common, account_id: dollarsAccount.id, amount: usd, currency: "USD" as const };

  return {
    ok: true,
    rows:
      input.side === "buy"
        ? [
            { ...pesosRow, direction: "out" },
            { ...dollarsRow, direction: "in" },
          ]
        : [
            { ...dollarsRow, direction: "out" },
            { ...pesosRow, direction: "in" },
          ],
  };
}

/** Diferencia entre lo contado y el saldo del sistema; sin filas si coincide. */
export function buildBalanceAdjustment(input: {
  account: (AccountRef & { balance: number }) | undefined;
  counted: number | null;
  date: string;
}): BuildResult {
  const { account, counted } = input;
  const errors: string[] = [];
  if (!account) errors.push("Elegí una cuenta.");
  if (counted === null || !Number.isFinite(counted)) errors.push("Cargá el saldo contado.");
  if (!ISO_DATE.test(input.date)) errors.push("La fecha es obligatoria.");
  if (errors.length > 0 || !account || counted === null) return { ok: false, errors };

  const diff = round2(counted - account.balance);
  if (diff === 0) return { ok: true, rows: [] };

  return {
    ok: true,
    rows: [
      {
        account_id: account.id,
        direction: diff > 0 ? "in" : "out",
        amount: Math.abs(diff),
        currency: account.currency,
        exchange_rate: 1,
        category: "ajuste",
        description: "Ajuste por conteo",
        transfer_group_id: null,
        tx_date: input.date,
      },
    ],
  };
}

/** Ingresos y egresos del período por moneda. Transferencias y cambios de moneda no cuentan. */
export function periodTotals(
  rows: { direction: Direction; amount: number; currency: Currency; transfer_group_id: string | null }[]
): Record<Currency, { in: number; out: number }> {
  const totals: Record<Currency, { in: number; out: number }> = {
    ARS: { in: 0, out: 0 },
    USD: { in: 0, out: 0 },
  };
  for (const row of rows) {
    if (row.transfer_group_id) continue;
    totals[row.currency][row.direction] = round2(totals[row.currency][row.direction] + row.amount);
  }
  return totals;
}
```

- [ ] **Step 4: Correr y ver que pasen**

Run: `npx vitest run src/lib/finance`
Expected: PASS (todos los de `categories` y `movements`).

- [ ] **Step 5: Commit**

```bash
git add src/lib/finance/movements.ts src/lib/finance/movements.test.ts
git commit -m "feat: armado y validación de movimientos de finanzas"
```

---

### Task 5: Cobros de trabajos (`job-payments`)

**Files:**
- Create: `src/lib/jobs/job-payments.ts`
- Test: `src/lib/jobs/job-payments.test.ts`

- [ ] **Step 1: Escribir los tests**

```ts
import { describe, expect, it } from "vitest";
import { paymentArs, paymentsTotalArs, validatePayments } from "./job-payments";

const accounts = [
  { id: "ars", currency: "ARS" as const },
  { id: "usd", currency: "USD" as const },
];

describe("paymentArs", () => {
  it("un cobro en pesos va tal cual", () => {
    expect(paymentArs({ accountId: "ars", amount: 30000, rate: null }, accounts)).toBe(30000);
  });

  it("un cobro en dólares se multiplica por su cotización", () => {
    expect(paymentArs({ accountId: "usd", amount: 20, rate: 1300 }, accounts)).toBe(26000);
  });

  it("sin cotización o sin cuenta no se puede calcular", () => {
    expect(paymentArs({ accountId: "usd", amount: 20, rate: null }, accounts)).toBeNull();
    expect(paymentArs({ accountId: "", amount: 20, rate: null }, accounts)).toBeNull();
  });
});

describe("paymentsTotalArs", () => {
  it("suma los cobros en pesos e ignora los incompletos", () => {
    expect(
      paymentsTotalArs(
        [
          { accountId: "ars", amount: 30000, rate: null },
          { accountId: "usd", amount: 20, rate: 1300 },
          { accountId: "usd", amount: 10, rate: null },
        ],
        accounts
      )
    ).toBe(56000);
  });

  it("sin cobros da 0", () => {
    expect(paymentsTotalArs([], accounts)).toBe(0);
  });
});

describe("validatePayments", () => {
  it("exige cuenta y monto", () => {
    expect(validatePayments([{ accountId: "", amount: 0, rate: null }], accounts)).toEqual([
      "Cobro 1: elegí una cuenta.",
      "Cobro 1: el monto tiene que ser mayor a 0.",
    ]);
  });

  it("exige cotización en los cobros en dólares", () => {
    expect(validatePayments([{ accountId: "usd", amount: 20, rate: null }], accounts)).toEqual([
      "Cobro 1: cargá la cotización del dólar.",
    ]);
  });

  it("cobros completos no tienen errores", () => {
    expect(
      validatePayments(
        [
          { accountId: "ars", amount: 1000, rate: null },
          { accountId: "usd", amount: 5, rate: 1200 },
        ],
        accounts
      )
    ).toEqual([]);
  });
});
```

- [ ] **Step 2: Correr y ver que fallen**

Run: `npx vitest run src/lib/jobs/job-payments.test.ts`
Expected: FAIL — `Cannot find module './job-payments'`.

- [ ] **Step 3: Implementar**

```ts
import type { Currency } from "@/lib/supabase/types";

/** Un cobro del formulario. `rate` solo se usa si la cuenta es en dólares. */
export type JobPaymentInput = { accountId: string; amount: number | null; rate: number | null };

export type PaymentAccount = { id: string; currency: Currency };

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Cobro convertido a pesos; null si falta la cuenta, el monto o (en USD) la cotización. */
export function paymentArs(payment: JobPaymentInput, accounts: PaymentAccount[]): number | null {
  const account = accounts.find((a) => a.id === payment.accountId);
  if (!account || payment.amount === null || !Number.isFinite(payment.amount)) return null;
  if (account.currency === "ARS") return payment.amount;
  if (payment.rate === null || !(payment.rate > 0)) return null;
  return payment.amount * payment.rate;
}

/** Total cobrado en pesos = suma de los cobros convertidos. */
export function paymentsTotalArs(payments: JobPaymentInput[], accounts: PaymentAccount[]): number {
  return round2(payments.reduce((sum, p) => sum + (paymentArs(p, accounts) ?? 0), 0));
}

export function validatePayments(payments: JobPaymentInput[], accounts: PaymentAccount[]): string[] {
  const errors: string[] = [];
  payments.forEach((payment, i) => {
    const n = i + 1;
    const account = accounts.find((a) => a.id === payment.accountId);
    if (!account) errors.push(`Cobro ${n}: elegí una cuenta.`);
    if (!(payment.amount !== null && Number.isFinite(payment.amount) && payment.amount > 0)) {
      errors.push(`Cobro ${n}: el monto tiene que ser mayor a 0.`);
    }
    if (account?.currency === "USD" && !(payment.rate !== null && payment.rate > 0)) {
      errors.push(`Cobro ${n}: cargá la cotización del dólar.`);
    }
  });
  return errors;
}
```

- [ ] **Step 4: Correr y ver que pasen**

Run: `npx vitest run src/lib/jobs/job-payments.test.ts`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add src/lib/jobs/job-payments.ts src/lib/jobs/job-payments.test.ts
git commit -m "feat: total y validación de los cobros de un trabajo"
```

---

### Task 6: Cobros en el trabajo (validación, servicio, action, formulario y detalle)

Todos estos cambios van juntos porque cambian la firma de `validateJobInput` y el tipo `JobFormInput`.

**Files:**
- Modify: `src/lib/jobs/job-input.ts`, `src/lib/jobs/job-input.test.ts`
- Modify: `src/lib/services/jobs.ts`
- Modify: `src/app/(app)/trabajos/actions.ts`
- Modify: `src/components/jobs/new-job-form.tsx`
- Modify: `src/app/(app)/trabajos/nuevo/page.tsx`
- Modify: `src/app/(app)/trabajos/[id]/page.tsx`

- [ ] **Step 1: Reescribir los tests de `job-input`**

Reemplazar todo `src/lib/jobs/job-input.test.ts` por:

```ts
import { describe, expect, it } from "vitest";
import { validateJobInput, type JobFormInput } from "./job-input";

const accounts = [
  { id: "ars", currency: "ARS" as const },
  { id: "usd", currency: "USD" as const },
];

const base: JobFormInput = {
  jobDate: "2026-12-02",
  description: "Cambio de módulo iPhone 13",
  clientName: "",
  city: "",
  notes: "",
  dolarCompra: null,
  dolarVenta: null,
  manualLabor: null,
  parts: [],
  costs: [],
  payments: [{ accountId: "ars", amount: 50000, rate: null }],
};

describe("validateJobInput", () => {
  it("un trabajo mínimo es válido y arma el payload", () => {
    const result = validateJobInput(base, accounts);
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
    expect(result.payload.payments).toEqual([{ account_id: "ars", amount: 50000, exchange_rate: 1 }]);
  });

  it("recorta los textos", () => {
    const result = validateJobInput(
      { ...base, description: "  Pantalla  ", clientName: " Ana ", city: " Rosario " },
      accounts
    );
    expect(result.ok && result.payload.job).toMatchObject({
      description: "Pantalla",
      client_name: "Ana",
      city: "Rosario",
    });
  });

  it("exige descripción y fecha", () => {
    const result = validateJobInput({ ...base, description: " ", jobDate: "" }, accounts);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual(["La fecha es obligatoria.", "Describí el trabajo."]);
  });

  it("sin cobros el total es 0", () => {
    const result = validateJobInput({ ...base, payments: [] }, accounts);
    expect(result.ok && result.payload.job.total_charged).toBe(0);
  });

  it("el total suma cobros en pesos y en dólares con su cotización", () => {
    const result = validateJobInput(
      {
        ...base,
        payments: [
          { accountId: "ars", amount: 30000, rate: null },
          { accountId: "usd", amount: 20, rate: 1300 },
        ],
      },
      accounts
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.job.total_charged).toBe(56000);
    expect(result.payload.payments).toEqual([
      { account_id: "ars", amount: 30000, exchange_rate: 1 },
      { account_id: "usd", amount: 20, exchange_rate: 1300 },
    ]);
  });

  it("rechaza cobros incompletos", () => {
    const result = validateJobInput({ ...base, payments: [{ accountId: "", amount: 0, rate: null }] }, accounts);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      "Cobro 1: elegí una cuenta.",
      "Cobro 1: el monto tiene que ser mayor a 0.",
    ]);
  });

  it("rechaza repuestos sin artículo o con cantidad 0", () => {
    const result = validateJobInput(
      { ...base, parts: [{ articleId: "", quantity: 0, unitCost: 100, unitCostCurrency: "ARS" }] },
      accounts
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      "Repuesto 1: elegí un artículo.",
      "Repuesto 1: la cantidad tiene que ser mayor a 0.",
    ]);
  });

  it("rechaza costos externos sin concepto o sin monto", () => {
    const result = validateJobInput({ ...base, costs: [{ description: " ", amount: null }] }, accounts);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      "Costo externo 1: falta el concepto.",
      "Costo externo 1: cargá el monto.",
    ]);
  });

  it("exige dólar venta si hay costos en USD", () => {
    const result = validateJobInput(
      { ...base, parts: [{ articleId: "a1", quantity: 1, unitCost: 20, unitCostCurrency: "USD" }] },
      accounts
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual(["Cargá el dólar venta para convertir los costos en USD."]);
  });

  it("calcula insumos, mano de obra y costo en USD de cada repuesto", () => {
    const result = validateJobInput(
      {
        ...base,
        dolarVenta: 1200,
        payments: [{ accountId: "ars", amount: 60000, rate: null }],
        parts: [
          { articleId: "a1", quantity: 1, unitCost: 20, unitCostCurrency: "USD" },
          { articleId: "a2", quantity: 2, unitCost: 6000, unitCostCurrency: "ARS" },
        ],
        costs: [{ description: " Tercerizado: placa ", amount: 10000 }],
      },
      accounts
    );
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
    const result = validateJobInput(
      { ...base, parts: [{ articleId: "a2", quantity: 1, unitCost: 6000, unitCostCurrency: "ARS" }] },
      accounts
    );
    expect(result.ok && result.payload.parts[0].unit_cost_usd).toBeNull();
  });
});
```

- [ ] **Step 2: Correr y ver que fallen**

Run: `npx vitest run src/lib/jobs/job-input.test.ts`
Expected: FAIL (no existe `payments` en el payload; el total sale de `total`).

- [ ] **Step 3: Actualizar `job-input.ts`**

a) Imports — reemplazar:

```ts
import { computeJobTotals } from "./job-totals";
```

por:

```ts
import { computeJobTotals } from "./job-totals";
import {
  paymentsTotalArs,
  validatePayments,
  type JobPaymentInput,
  type PaymentAccount,
} from "./job-payments";
```

b) En `JobFormInput`, reemplazar:

```ts
  total: number | null;
  manualLabor: number | null;
  parts: JobPartInput[];
  costs: JobCostInput[];
};
```

por:

```ts
  manualLabor: number | null;
  parts: JobPartInput[];
  costs: JobCostInput[];
  payments: JobPaymentInput[];
};
```

c) En `JobPayload`, reemplazar:

```ts
  costs: { description: string; amount: number }[];
};
```

por:

```ts
  costs: { description: string; amount: number }[];
  payments: { account_id: string; amount: number; exchange_rate: number }[];
};
```

d) Firma y comentario — reemplazar:

```ts
/**
 * Valida el formulario y arma el payload de fn_create_job. Se usa en el
 * cliente (mensajes inmediatos) y otra vez en la server action.
 */
export function validateJobInput(input: JobFormInput): JobValidation {
```

por:

```ts
/**
 * Valida el formulario y arma el payload de fn_create_job. Se usa en el
 * cliente (mensajes inmediatos) y otra vez en la server action. El total
 * cobrado sale de los cobros; `accounts` da la moneda de cada cuenta.
 */
export function validateJobInput(input: JobFormInput, accounts: PaymentAccount[]): JobValidation {
```

e) Borrar la línea:

```ts
  if (!isNonNegative(input.total)) errors.push("Cargá el total cobrado.");
```

f) Reemplazar:

```ts
  const totals = computeJobTotals({
    parts: input.parts,
    costs: input.costs,
    dolarVenta: input.dolarVenta,
    total: input.total,
    manualLabor: input.manualLabor,
  });
```

por:

```ts
  errors.push(...validatePayments(input.payments, accounts));

  const total = paymentsTotalArs(input.payments, accounts);
  const totals = computeJobTotals({
    parts: input.parts,
    costs: input.costs,
    dolarVenta: input.dolarVenta,
    total,
    manualLabor: input.manualLabor,
  });
```

g) Reemplazar:

```ts
        total_charged: input.total as number,
```

por:

```ts
        total_charged: total,
```

h) Reemplazar:

```ts
      costs: input.costs.map((cost) => ({
        description: cost.description.trim(),
        amount: cost.amount as number,
      })),
    },
  };
}
```

por:

```ts
      costs: input.costs.map((cost) => ({
        description: cost.description.trim(),
        amount: cost.amount as number,
      })),
      payments: input.payments.map((payment) => {
        const isUsd = accounts.find((a) => a.id === payment.accountId)?.currency === "USD";
        return {
          account_id: payment.accountId,
          amount: payment.amount as number,
          exchange_rate: isUsd ? (payment.rate as number) : 1,
        };
      }),
    },
  };
}
```

- [ ] **Step 4: Correr los tests de jobs**

Run: `npx vitest run src/lib/jobs`
Expected: PASS.

- [ ] **Step 5: Servicio de trabajos**

En `src/lib/services/jobs.ts`:

Reemplazar:

```ts
import type { Job, JobCost, JobPart } from "@/lib/supabase/types";
```

por:

```ts
import type { Currency, Job, JobCost, JobPart } from "@/lib/supabase/types";
```

Reemplazar:

```ts
export type JobDetail = Job & {
  parts: (JobPart & { article: { id: string; name: string } | null })[];
  costs: JobCost[];
};
```

por:

```ts
export type JobPaymentDetail = {
  id: string;
  amount: number;
  currency: Currency;
  exchange_rate: number;
  account: { name: string } | null;
};

export type JobDetail = Job & {
  parts: (JobPart & { article: { id: string; name: string } | null })[];
  costs: JobCost[];
  payments: JobPaymentDetail[];
};
```

Reemplazar:

```ts
    p_costs: payload.costs,
  });
```

por:

```ts
    p_costs: payload.costs,
    p_payments: payload.payments,
  });
```

Reemplazar:

```ts
    .select("*, parts:job_parts(*, article:articles(id, name)), costs:job_costs(*)")
```

por:

```ts
    .select(
      "*, parts:job_parts(*, article:articles(id, name)), costs:job_costs(*), payments:transactions(id, amount, currency, exchange_rate, account:accounts(name))"
    )
```

- [ ] **Step 6: Servicio de finanzas — solo `listAccounts` por ahora**

Crear `src/lib/services/finance.ts` (la Task 7 le agrega el resto):

```ts
import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Account } from "@/lib/supabase/types";

export async function listAccounts(): Promise<Account[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("accounts")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data as Account[]).map((a) => ({ ...a, balance: Number(a.balance) }));
}
```

- [ ] **Step 7: Action de crear trabajo**

En `src/app/(app)/trabajos/actions.ts`:

Reemplazar:

```ts
import { createJob, deleteJob } from "@/lib/services/jobs";
```

por:

```ts
import { createJob, deleteJob } from "@/lib/services/jobs";
import { listAccounts } from "@/lib/services/finance";
```

Reemplazar:

```ts
  const result = validateJobInput(input);
```

por:

```ts
  const accounts = await listAccounts();
  const result = validateJobInput(input, accounts);
```

Y en `createJobAction` y `deleteJobAction`, después de `revalidatePath("/stock", "layout");` agregar:

```ts
  revalidatePath("/finanzas");
```

- [ ] **Step 8: Formulario — sección Cobros**

En `src/components/jobs/new-job-form.tsx`:

a) Reemplazar el import de `job-input`:

```ts
import {
  validateJobInput,
  type JobCostInput,
  type JobFormInput,
  type JobPartInput,
} from "@/lib/jobs/job-input";
```

por:

```ts
import {
  validateJobInput,
  type JobCostInput,
  type JobFormInput,
  type JobPartInput,
} from "@/lib/jobs/job-input";
import { paymentsTotalArs, type JobPaymentInput } from "@/lib/jobs/job-payments";
```

b) Reemplazar:

```ts
type PartRow = JobPartInput & { key: number };
type CostRow = JobCostInput & { key: number };
```

por:

```ts
export type PaymentAccountOption = { id: string; name: string; currency: Currency };

type PartRow = JobPartInput & { key: number };
type CostRow = JobCostInput & { key: number };
type PaymentRow = JobPaymentInput & { key: number };
```

c) Props — reemplazar:

```ts
export function NewJobForm({
  articles,
  cities,
  defaultDate,
  defaultDolarCompra,
  defaultDolarVenta,
}: {
  articles: PickerArticle[];
  cities: string[];
```

por:

```ts
export function NewJobForm({
  articles,
  accounts,
  cities,
  defaultDate,
  defaultDolarCompra,
  defaultDolarVenta,
}: {
  articles: PickerArticle[];
  accounts: PaymentAccountOption[];
  cities: string[];
```

d) Reemplazar:

```ts
  const [total, setTotal] = useState<number | null>(null);
```

por:

```ts
  const [payments, setPayments] = useState<PaymentRow[]>(() => [
    { key: 0, accountId: accounts[0]?.id ?? "", amount: null, rate: null },
  ]);
```

e) Reemplazar:

```ts
  const totals = computeJobTotals({ parts, costs, dolarVenta, total, manualLabor });
```

por:

```ts
  const currencyOf = (accountId: string) => accounts.find((a) => a.id === accountId)?.currency;
  // En un cobro en USD sin cotización propia se usa el dólar compra del trabajo.
  const paymentInputs: JobPaymentInput[] = payments.map((p) => ({
    accountId: p.accountId,
    amount: p.amount,
    rate: currencyOf(p.accountId) === "USD" ? (p.rate ?? dolarCompra) : null,
  }));
  const total = paymentsTotalArs(paymentInputs, accounts);
  const totals = computeJobTotals({ parts, costs, dolarVenta, total, manualLabor });
```

f) Después de la función `updateCost`, agregar:

```ts
  function updatePayment(key: number, patch: Partial<JobPaymentInput>) {
    setPayments((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  }
```

g) En `buildInput`, reemplazar:

```ts
      total,
      manualLabor,
```

por:

```ts
      manualLabor,
```

y reemplazar:

```ts
      costs: costs.map((c) => ({ description: c.description, amount: c.amount })),
    };
  }
```

por:

```ts
      costs: costs.map((c) => ({ description: c.description, amount: c.amount })),
      payments: paymentInputs,
    };
  }
```

h) En `handleSubmit`, reemplazar:

```ts
    const check = validateJobInput(input);
```

por:

```ts
    const check = validateJobInput(input, accounts);
```

i) Agregar la tarjeta Cobros antes de Montos — reemplazar:

```tsx
      <Card>
        <CardHeader>
          <CardTitle>Montos</CardTitle>
```

por:

```tsx
      <Card>
        <CardHeader>
          <CardTitle>Cobros</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {accounts.length === 0 && (
            <p className="text-sm text-destructive">
              No hay cuentas cargadas: falta aplicar la migración de Finanzas.
            </p>
          )}
          {payments.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Sin cobros: el trabajo se guarda con total $0.
            </p>
          )}
          {payments.map((payment) => {
            const currency = currencyOf(payment.accountId);
            return (
              <div key={payment.key} className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Cuenta</Label>
                  <select
                    className={selectClass}
                    value={payment.accountId}
                    onChange={(e) => updatePayment(payment.key, { accountId: e.target.value })}
                  >
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Monto ({currency ?? "—"})</Label>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    className="w-32"
                    onWheel={blurOnWheel}
                    value={payment.amount ?? ""}
                    onChange={(e) => updatePayment(payment.key, { amount: toNumber(e.target.value) })}
                  />
                </div>
                {currency === "USD" && (
                  <div className="space-y-1">
                    <Label className="text-xs">Cotización</Label>
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      className="w-28"
                      onWheel={blurOnWheel}
                      value={payment.rate ?? dolarCompra ?? ""}
                      onChange={(e) => updatePayment(payment.key, { rate: toNumber(e.target.value) })}
                    />
                  </div>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setPayments((prev) => prev.filter((p) => p.key !== payment.key))}
                >
                  Quitar
                </Button>
              </div>
            );
          })}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              setPayments((prev) => [
                ...prev,
                { key: nextKey(), accountId: accounts[0]?.id ?? "", amount: null, rate: null },
              ])
            }
          >
            + Agregar cobro
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Montos</CardTitle>
```

j) Total como valor calculado — reemplazar:

```tsx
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
```

por:

```tsx
          <div className="space-y-2">
            <Label>Total cobrado</Label>
            <div className="flex h-9 items-center text-sm font-medium">{ars.format(total)}</div>
          </div>
```

- [ ] **Step 9: Página de nuevo trabajo — pasar las cuentas**

En `src/app/(app)/trabajos/nuevo/page.tsx`:

Agregar el import:

```tsx
import { listAccounts } from "@/lib/services/finance";
```

Reemplazar:

```tsx
  const [articles, cities, rate] = await Promise.all([
    listArticles(),
    listJobCities(),
    getTodayExchangeRate(),
  ]);
```

por:

```tsx
  const [articles, accounts, cities, rate] = await Promise.all([
    listArticles(),
    listAccounts(),
    listJobCities(),
    getTodayExchangeRate(),
  ]);
```

y reemplazar:

```tsx
        cities={cities}
```

por:

```tsx
        accounts={accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
        cities={cities}
```

- [ ] **Step 10: Detalle — tabla de cobros**

En `src/app/(app)/trabajos/[id]/page.tsx`:

Agregar el import:

```tsx
import { formatMoney } from "@/lib/finance/format";
```

Reemplazar:

```tsx
      <p className="text-sm text-muted-foreground">
        Dólar compra {job.dolar_compra_rate ?? "—"} · Dólar venta {job.dolar_venta_rate ?? "—"}
      </p>
```

por:

```tsx
      <p className="text-sm text-muted-foreground">
        Dólar compra {job.dolar_compra_rate ?? "—"} · Dólar venta {job.dolar_venta_rate ?? "—"}
      </p>

      <Card>
        <CardHeader>
          <CardTitle>Cobros</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Cuenta</TableHead>
                <TableHead className="text-right">Monto</TableHead>
                <TableHead className="text-right">Cotización</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {job.payments.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} className="py-6 text-center text-muted-foreground">
                    Sin cobros registrados en cuentas.
                  </TableCell>
                </TableRow>
              )}
              {job.payments.map((payment) => (
                <TableRow key={payment.id}>
                  <TableCell>{payment.account?.name ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    {formatMoney(Number(payment.amount), payment.currency)}
                  </TableCell>
                  <TableCell className="text-right">
                    {payment.currency === "USD" ? payment.exchange_rate : "—"}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
```

- [ ] **Step 11: Verificar todo**

Run: `npx vitest run && npx tsc --noEmit && npx eslint src`
Expected: tests pasan, sin errores de tipos ni de lint.

- [ ] **Step 12: Commit**

```bash
git add src/lib/jobs src/lib/services/jobs.ts src/lib/services/finance.ts "src/app/(app)/trabajos" src/components/jobs/new-job-form.tsx
git commit -m "feat: cobros por cuenta en el formulario de trabajo"
```

---

### Task 7: Servicio y server actions de Finanzas

**Files:**
- Modify: `src/lib/services/finance.ts`
- Create: `src/app/(app)/finanzas/actions.ts`

- [ ] **Step 1: Completar el servicio**

En `src/lib/services/finance.ts`, reemplazar:

```ts
import type { Account } from "@/lib/supabase/types";
```

por:

```ts
import type { Account, Transaction } from "@/lib/supabase/types";
import type { TransactionRow } from "@/lib/finance/movements";
import { monthRange } from "@/lib/dates";

export type TransactionWithAccount = Transaction & { account: { name: string } | null };
```

Y agregar al final:

```ts
/** Movimientos del más nuevo al más viejo, filtrados por cuenta, categoría y mes ("AAAA-MM"). */
export async function listTransactions(filters: {
  accountId?: string;
  category?: string;
  month?: string;
}): Promise<TransactionWithAccount[]> {
  const supabase = await createClient();
  let query = supabase
    .from("transactions")
    .select("*, account:accounts(name)")
    .order("tx_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (filters.accountId) query = query.eq("account_id", filters.accountId);
  if (filters.category) query = query.eq("category", filters.category);
  const range = filters.month ? monthRange(filters.month) : null;
  if (range) query = query.gte("tx_date", range.from).lt("tx_date", range.to);

  const { data, error } = await query;
  if (error) throw error;
  return (data as unknown as TransactionWithAccount[]).map((t) => ({
    ...t,
    amount: Number(t.amount),
    exchange_rate: Number(t.exchange_rate),
  }));
}

/** Un solo insert: las dos filas de una transferencia entran juntas o ninguna. */
export async function insertTransactions(rows: TransactionRow[]): Promise<void> {
  if (rows.length === 0) return;
  const supabase = await createClient();
  const { error } = await supabase.from("transactions").insert(rows);
  if (error) throw error;
}

/**
 * Borra un movimiento manual; si es parte de una transferencia o cambio de
 * moneda, borra el grupo entero. Los cobros de trabajos no se borran acá.
 */
export async function deleteTransaction(id: string): Promise<void> {
  const supabase = await createClient();
  const { data: tx, error } = await supabase
    .from("transactions")
    .select("id, job_id, transfer_group_id")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!tx) return;
  if (tx.job_id) throw new Error("Los cobros de un trabajo se borran borrando el trabajo.");

  const { error: deleteError } = tx.transfer_group_id
    ? await supabase.from("transactions").delete().eq("transfer_group_id", tx.transfer_group_id)
    : await supabase.from("transactions").delete().eq("id", id);
  if (deleteError) throw deleteError;
}
```

- [ ] **Step 2: Escribir las actions**

`src/app/(app)/finanzas/actions.ts`:

```ts
"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { deleteTransaction, insertTransactions, listAccounts } from "@/lib/services/finance";
import {
  buildBalanceAdjustment,
  buildDollarTrade,
  buildMovement,
  buildTransfer,
  type BuildResult,
  type Direction,
} from "@/lib/finance/movements";

export type FinanceActionResult = { errors: string[]; info?: string };

async function accountsById() {
  const accounts = await listAccounts();
  return new Map(accounts.map((a) => [a.id, a]));
}

async function save(result: BuildResult): Promise<FinanceActionResult> {
  if (!result.ok) return { errors: result.errors };
  try {
    await insertTransactions(result.rows);
  } catch (err) {
    console.error("[finanzas] no se pudo guardar:", err);
    return { errors: ["No se pudo guardar. Probá de nuevo."] };
  }
  revalidatePath("/finanzas");
  return { errors: [] };
}

export async function createMovementAction(input: {
  accountId: string;
  direction: Direction;
  amount: number | null;
  category: string;
  date: string;
  description: string;
}): Promise<FinanceActionResult> {
  const accounts = await accountsById();
  return save(
    buildMovement({
      account: accounts.get(input.accountId),
      direction: input.direction,
      amount: input.amount,
      category: input.category,
      date: input.date,
      description: input.description,
    })
  );
}

export async function createTransferAction(input: {
  fromId: string;
  toId: string;
  amount: number | null;
  date: string;
  description: string;
}): Promise<FinanceActionResult> {
  const accounts = await accountsById();
  return save(
    buildTransfer({
      from: accounts.get(input.fromId),
      to: accounts.get(input.toId),
      amount: input.amount,
      date: input.date,
      description: input.description,
      groupId: randomUUID(),
    })
  );
}

export async function createDollarTradeAction(input: {
  side: "buy" | "sell";
  pesosAccountId: string;
  dollarsAccountId: string;
  usd: number | null;
  ars: number | null;
  date: string;
  description: string;
}): Promise<FinanceActionResult> {
  const accounts = await accountsById();
  return save(
    buildDollarTrade({
      side: input.side,
      pesosAccount: accounts.get(input.pesosAccountId),
      dollarsAccount: accounts.get(input.dollarsAccountId),
      usd: input.usd,
      ars: input.ars,
      date: input.date,
      description: input.description,
      groupId: randomUUID(),
    })
  );
}

export async function adjustBalanceAction(input: {
  accountId: string;
  counted: number | null;
  date: string;
}): Promise<FinanceActionResult> {
  const accounts = await accountsById();
  const result = buildBalanceAdjustment({
    account: accounts.get(input.accountId),
    counted: input.counted,
    date: input.date,
  });
  if (result.ok && result.rows.length === 0) {
    return { errors: [], info: "El saldo ya coincide, no hace falta ajustar." };
  }
  return save(result);
}

export async function deleteTransactionAction(id: string): Promise<void> {
  await deleteTransaction(id);
  revalidatePath("/finanzas");
}
```

- [ ] **Step 3: Verificar**

Run: `npx tsc --noEmit && npx eslint src/lib/services "src/app/(app)/finanzas"`
Expected: sin errores.

- [ ] **Step 4: Commit**

```bash
git add src/lib/services/finance.ts "src/app/(app)/finanzas/actions.ts"
git commit -m "feat: servicio y server actions de Finanzas"
```

---

### Task 8: Diálogos de Finanzas

**Files:**
- Create: `src/components/finanzas/finance-dialog.tsx`
- Create: `src/components/finanzas/movement-dialog.tsx`
- Create: `src/components/finanzas/transfer-dialog.tsx`
- Create: `src/components/finanzas/dollar-trade-dialog.tsx`
- Create: `src/components/finanzas/adjust-balance-dialog.tsx`
- Create: `src/components/finanzas/delete-transaction-button.tsx`

El contenido del diálogo (Radix) se desmonta al cerrarse, así que el estado de cada formulario vive en un componente dentro de `DialogContent` y se reinicia solo al volver a abrir.

- [ ] **Step 1: Piezas compartidas**

`src/components/finanzas/finance-dialog.tsx`:

```tsx
"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { FinanceActionResult } from "@/app/(app)/finanzas/actions";
import type { Currency } from "@/lib/supabase/types";

export type ClientAccount = { id: string; name: string; currency: Currency; balance: number };

export const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function toNumber(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

export function FinanceDialog({
  triggerLabel,
  title,
  children,
}: {
  triggerLabel: string;
  title: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">{triggerLabel}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {children(() => setOpen(false))}
      </DialogContent>
    </Dialog>
  );
}

/** Envío de los formularios de Finanzas: errores, aviso informativo y cierre al terminar bien. */
export function useFinanceSubmit(onDone: () => void) {
  const [errors, setErrors] = useState<string[]>([]);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(action: () => Promise<FinanceActionResult>) {
    setErrors([]);
    setInfo(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.errors.length > 0) setErrors(result.errors);
        else if (result.info) setInfo(result.info);
        else onDone();
      } catch (err) {
        console.error("[finanzas] error al guardar:", err);
        setErrors(["No se pudo guardar. Probá de nuevo."]);
      }
    });
  }

  return { errors, info, pending, submit };
}

export function FormMessages({ errors, info }: { errors: string[]; info: string | null }) {
  return (
    <>
      {errors.length > 0 && (
        <ul className="space-y-1 text-sm text-destructive">
          {errors.map((err) => (
            <li key={err}>{err}</li>
          ))}
        </ul>
      )}
      {info && <p className="text-sm text-muted-foreground">{info}</p>}
    </>
  );
}

export function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

export function AccountSelect({
  id,
  accounts,
  value,
  onChange,
}: {
  id?: string;
  accounts: ClientAccount[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <select id={id} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name}
        </option>
      ))}
    </select>
  );
}
```

- [ ] **Step 2: Ingreso / Egreso**

`src/components/finanzas/movement-dialog.tsx`:

```tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { blurOnWheel } from "@/lib/blur-on-wheel";
import { manualCategories, type Direction } from "@/lib/finance/categories";
import { createMovementAction } from "@/app/(app)/finanzas/actions";
import {
  AccountSelect,
  Field,
  FinanceDialog,
  FormMessages,
  selectClass,
  toNumber,
  useFinanceSubmit,
  type ClientAccount,
} from "./finance-dialog";

export function MovementDialog({ accounts, today }: { accounts: ClientAccount[]; today: string }) {
  return (
    <FinanceDialog triggerLabel="Ingreso / Egreso" title="Nuevo ingreso o egreso">
      {(close) => <MovementForm accounts={accounts} today={today} onDone={close} />}
    </FinanceDialog>
  );
}

function MovementForm({
  accounts,
  today,
  onDone,
}: {
  accounts: ClientAccount[];
  today: string;
  onDone: () => void;
}) {
  const [direction, setDirection] = useState<Direction>("out");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [amount, setAmount] = useState<number | null>(null);
  const [category, setCategory] = useState("");
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState("");
  const { errors, info, pending, submit } = useFinanceSubmit(onDone);
  const currency = accounts.find((a) => a.id === accountId)?.currency;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(() => createMovementAction({ accountId, direction, amount, category, date, description }));
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tipo" htmlFor="mov_direction">
          <select
            id="mov_direction"
            className={selectClass}
            value={direction}
            onChange={(e) => {
              setDirection(e.target.value as Direction);
              setCategory("");
            }}
          >
            <option value="out">Egreso</option>
            <option value="in">Ingreso</option>
          </select>
        </Field>
        <Field label="Cuenta" htmlFor="mov_account">
          <AccountSelect id="mov_account" accounts={accounts} value={accountId} onChange={setAccountId} />
        </Field>
      </div>
      <Field label={`Monto (${currency ?? "—"})`} htmlFor="mov_amount">
        <Input
          id="mov_amount"
          type="number"
          min="0"
          step="any"
          onWheel={blurOnWheel}
          value={amount ?? ""}
          onChange={(e) => setAmount(toNumber(e.target.value))}
        />
      </Field>
      <Field label="Categoría" htmlFor="mov_category">
        <select
          id="mov_category"
          className={selectClass}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">Elegí una categoría...</option>
          {manualCategories(direction).map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Fecha" htmlFor="mov_date">
          <Input id="mov_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Descripción (opcional)" htmlFor="mov_description">
          <Input id="mov_description" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </div>
      <FormMessages errors={errors} info={info} />
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Guardando..." : "Guardar"}
      </Button>
    </form>
  );
}
```

- [ ] **Step 3: Transferencia**

`src/components/finanzas/transfer-dialog.tsx`:

```tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { blurOnWheel } from "@/lib/blur-on-wheel";
import { createTransferAction } from "@/app/(app)/finanzas/actions";
import {
  AccountSelect,
  Field,
  FinanceDialog,
  FormMessages,
  toNumber,
  useFinanceSubmit,
  type ClientAccount,
} from "./finance-dialog";

export function TransferDialog({ accounts, today }: { accounts: ClientAccount[]; today: string }) {
  return (
    <FinanceDialog triggerLabel="Transferencia" title="Transferencia entre cuentas">
      {(close) => <TransferForm accounts={accounts} today={today} onDone={close} />}
    </FinanceDialog>
  );
}

function TransferForm({
  accounts,
  today,
  onDone,
}: {
  accounts: ClientAccount[];
  today: string;
  onDone: () => void;
}) {
  const [fromId, setFromId] = useState(accounts[0]?.id ?? "");
  const from = accounts.find((a) => a.id === fromId);
  // Destinos posibles: otra cuenta de la misma moneda.
  const destinations = accounts.filter((a) => a.id !== fromId && a.currency === from?.currency);
  const [toId, setToId] = useState(destinations[0]?.id ?? "");
  const [amount, setAmount] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState("");
  const { errors, info, pending, submit } = useFinanceSubmit(onDone);

  function changeFrom(id: string) {
    setFromId(id);
    const currency = accounts.find((a) => a.id === id)?.currency;
    setToId(accounts.find((a) => a.id !== id && a.currency === currency)?.id ?? "");
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(() => createTransferAction({ fromId, toId, amount, date, description }));
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Desde" htmlFor="tr_from">
          <AccountSelect id="tr_from" accounts={accounts} value={fromId} onChange={changeFrom} />
        </Field>
        <Field label="Hacia" htmlFor="tr_to">
          {destinations.length > 0 ? (
            <AccountSelect id="tr_to" accounts={destinations} value={toId} onChange={setToId} />
          ) : (
            <p className="text-sm text-muted-foreground">No hay otra cuenta en esta moneda.</p>
          )}
        </Field>
      </div>
      <Field label={`Monto (${from?.currency ?? "—"})`} htmlFor="tr_amount">
        <Input
          id="tr_amount"
          type="number"
          min="0"
          step="any"
          onWheel={blurOnWheel}
          value={amount ?? ""}
          onChange={(e) => setAmount(toNumber(e.target.value))}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Fecha" htmlFor="tr_date">
          <Input id="tr_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Descripción (opcional)" htmlFor="tr_description">
          <Input id="tr_description" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </div>
      <FormMessages errors={errors} info={info} />
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Guardando..." : "Transferir"}
      </Button>
    </form>
  );
}
```

- [ ] **Step 4: Comprar / vender dólares**

`src/components/finanzas/dollar-trade-dialog.tsx`:

```tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { blurOnWheel } from "@/lib/blur-on-wheel";
import { createDollarTradeAction } from "@/app/(app)/finanzas/actions";
import {
  AccountSelect,
  Field,
  FinanceDialog,
  FormMessages,
  selectClass,
  toNumber,
  useFinanceSubmit,
  type ClientAccount,
} from "./finance-dialog";

type RateDefaults = { buy: number | null; sell: number | null };

export function DollarTradeDialog({
  accounts,
  today,
  rates,
}: {
  accounts: ClientAccount[];
  today: string;
  rates: RateDefaults;
}) {
  return (
    <FinanceDialog triggerLabel="Comprar / vender dólares" title="Comprar o vender dólares">
      {(close) => <DollarTradeForm accounts={accounts} today={today} rates={rates} onDone={close} />}
    </FinanceDialog>
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function DollarTradeForm({
  accounts,
  today,
  rates,
  onDone,
}: {
  accounts: ClientAccount[];
  today: string;
  rates: RateDefaults;
  onDone: () => void;
}) {
  const pesosAccounts = accounts.filter((a) => a.currency === "ARS");
  const dollarsAccounts = accounts.filter((a) => a.currency === "USD");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [pesosAccountId, setPesosAccountId] = useState(pesosAccounts[0]?.id ?? "");
  const [dollarsAccountId, setDollarsAccountId] = useState(dollarsAccounts[0]?.id ?? "");
  const [usd, setUsd] = useState<number | null>(null);
  const [rate, setRate] = useState<number | null>(null); // null = la del día según el sentido
  const [arsManual, setArsManual] = useState<number | null>(null); // null = USD × cotización
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState("");
  const { errors, info, pending, submit } = useFinanceSubmit(onDone);

  // Comprar dólares se paga al dólar venta; venderlos se cobra al dólar compra.
  const effectiveRate = rate ?? (side === "buy" ? rates.sell : rates.buy);
  const ars = arsManual ?? (usd !== null && effectiveRate !== null ? round2(usd * effectiveRate) : null);
  // Si se corrigieron los pesos, la cotización pasa a ser pesos ÷ dólares.
  const shownRate =
    arsManual !== null && usd ? Math.round((arsManual / usd) * 10000) / 10000 : effectiveRate;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(() =>
          createDollarTradeAction({ side, pesosAccountId, dollarsAccountId, usd, ars, date, description })
        );
      }}
    >
      <Field label="Operación" htmlFor="fx_side">
        <select
          id="fx_side"
          className={selectClass}
          value={side}
          onChange={(e) => {
            setSide(e.target.value as "buy" | "sell");
            setRate(null);
            setArsManual(null);
          }}
        >
          <option value="buy">Comprar dólares (salen pesos)</option>
          <option value="sell">Vender dólares (entran pesos)</option>
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Cuenta en pesos" htmlFor="fx_pesos">
          <AccountSelect
            id="fx_pesos"
            accounts={pesosAccounts}
            value={pesosAccountId}
            onChange={setPesosAccountId}
          />
        </Field>
        <Field label="Cuenta en dólares" htmlFor="fx_dollars">
          <AccountSelect
            id="fx_dollars"
            accounts={dollarsAccounts}
            value={dollarsAccountId}
            onChange={setDollarsAccountId}
          />
        </Field>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Dólares" htmlFor="fx_usd">
          <Input
            id="fx_usd"
            type="number"
            min="0"
            step="any"
            onWheel={blurOnWheel}
            value={usd ?? ""}
            onChange={(e) => {
              setUsd(toNumber(e.target.value));
              setArsManual(null);
            }}
          />
        </Field>
        <Field label="Cotización" htmlFor="fx_rate">
          <Input
            id="fx_rate"
            type="number"
            min="0"
            step="any"
            onWheel={blurOnWheel}
            value={shownRate ?? ""}
            onChange={(e) => {
              setRate(toNumber(e.target.value));
              setArsManual(null);
            }}
          />
        </Field>
        <Field label="Pesos" htmlFor="fx_ars">
          <Input
            id="fx_ars"
            type="number"
            min="0"
            step="any"
            onWheel={blurOnWheel}
            value={ars ?? ""}
            onChange={(e) => setArsManual(toNumber(e.target.value))}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Fecha" htmlFor="fx_date">
          <Input id="fx_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Descripción (opcional)" htmlFor="fx_description">
          <Input id="fx_description" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </div>
      <FormMessages errors={errors} info={info} />
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Guardando..." : side === "buy" ? "Comprar" : "Vender"}
      </Button>
    </form>
  );
}
```

- [ ] **Step 5: Ajustar saldo**

`src/components/finanzas/adjust-balance-dialog.tsx`:

```tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { blurOnWheel } from "@/lib/blur-on-wheel";
import { formatMoney } from "@/lib/finance/format";
import { adjustBalanceAction } from "@/app/(app)/finanzas/actions";
import {
  AccountSelect,
  Field,
  FinanceDialog,
  FormMessages,
  toNumber,
  useFinanceSubmit,
  type ClientAccount,
} from "./finance-dialog";

export function AdjustBalanceDialog({ accounts, today }: { accounts: ClientAccount[]; today: string }) {
  return (
    <FinanceDialog triggerLabel="Ajustar saldo" title="Ajustar saldo (conteo)">
      {(close) => <AdjustBalanceForm accounts={accounts} today={today} onDone={close} />}
    </FinanceDialog>
  );
}

function AdjustBalanceForm({
  accounts,
  today,
  onDone,
}: {
  accounts: ClientAccount[];
  today: string;
  onDone: () => void;
}) {
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [counted, setCounted] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const { errors, info, pending, submit } = useFinanceSubmit(onDone);
  const account = accounts.find((a) => a.id === accountId);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(() => adjustBalanceAction({ accountId, counted, date }));
      }}
    >
      <Field label="Cuenta" htmlFor="adj_account">
        <AccountSelect id="adj_account" accounts={accounts} value={accountId} onChange={setAccountId} />
      </Field>
      {account && (
        <p className="text-sm text-muted-foreground">
          Saldo en el sistema: {formatMoney(account.balance, account.currency)}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label={`Saldo contado (${account?.currency ?? "—"})`} htmlFor="adj_counted">
          <Input
            id="adj_counted"
            type="number"
            step="any"
            onWheel={blurOnWheel}
            value={counted ?? ""}
            onChange={(e) => setCounted(toNumber(e.target.value))}
          />
        </Field>
        <Field label="Fecha" htmlFor="adj_date">
          <Input id="adj_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <FormMessages errors={errors} info={info} />
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Guardando..." : "Ajustar"}
      </Button>
    </form>
  );
}
```

- [ ] **Step 6: Botón de borrar**

`src/components/finanzas/delete-transaction-button.tsx`:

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
import { deleteTransactionAction } from "@/app/(app)/finanzas/actions";

export function DeleteTransactionButton({ id, isGroup }: { id: string; isGroup: boolean }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleDelete() {
    setError(null);
    startTransition(async () => {
      try {
        await deleteTransactionAction(id);
        setOpen(false);
      } catch (err) {
        console.error("[finanzas] no se pudo borrar el movimiento:", err);
        setError("No se pudo borrar el movimiento. Probá de nuevo.");
      }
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
          <AlertDialogTitle>¿Borrar este movimiento?</AlertDialogTitle>
          <AlertDialogDescription>
            {isGroup
              ? "Es parte de una transferencia o cambio de moneda: se borran las dos partes y los saldos de las dos cuentas vuelven atrás."
              : "El saldo de la cuenta vuelve atrás."}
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

- [ ] **Step 7: Verificar**

Run: `npx tsc --noEmit && npx eslint src/components/finanzas`
Expected: sin errores.

- [ ] **Step 8: Commit**

```bash
git add src/components/finanzas
git commit -m "feat: diálogos de Finanzas (movimiento, transferencia, dólares, ajuste, borrar)"
```

---

### Task 9: Página `/finanzas`

**Files:**
- Replace: `src/app/(app)/finanzas/page.tsx`

- [ ] **Step 1: Escribir la página**

Reemplazar todo el archivo por:

```tsx
import Link from "next/link";
import { listAccounts, listTransactions } from "@/lib/services/finance";
import { getTodayExchangeRate } from "@/lib/fx/get-rate";
import { todayInArgentina } from "@/lib/dates";
import { CATEGORIES, categoryLabel } from "@/lib/finance/categories";
import { formatMoney } from "@/lib/finance/format";
import { periodTotals } from "@/lib/finance/movements";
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
import { MovementDialog } from "@/components/finanzas/movement-dialog";
import { TransferDialog } from "@/components/finanzas/transfer-dialog";
import { DollarTradeDialog } from "@/components/finanzas/dollar-trade-dialog";
import { AdjustBalanceDialog } from "@/components/finanzas/adjust-balance-dialog";
import { DeleteTransactionButton } from "@/components/finanzas/delete-transaction-button";

const filterClass =
  "h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export default async function FinanzasPage({
  searchParams,
}: {
  searchParams: Promise<{ cuenta?: string; categoria?: string; mes?: string }>;
}) {
  const { cuenta, categoria, mes } = await searchParams;
  const today = todayInArgentina();
  const month = mes || today.slice(0, 7);

  const [accounts, transactions, rate] = await Promise.all([
    listAccounts(),
    listTransactions({ accountId: cuenta || undefined, category: categoria || undefined, month }),
    getTodayExchangeRate(),
  ]);
  // "fallback" es un valor de emergencia, no una cotización real: mejor vacío.
  const hasRate = rate.source !== "fallback";
  const clientAccounts = accounts.map((a) => ({
    id: a.id,
    name: a.name,
    currency: a.currency,
    balance: a.balance,
  }));
  const totals = periodTotals(transactions);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Finanzas</h1>

      {accounts.length === 0 ? (
        <p className="text-sm text-destructive">
          No hay cuentas cargadas: falta aplicar la migración 0007_finanzas.sql.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          {accounts.map((account) => (
            <Card key={account.id}>
              <CardContent className="pt-6">
                <div className="text-sm text-muted-foreground">{account.name}</div>
                <div className="text-2xl font-semibold">
                  {formatMoney(account.balance, account.currency)}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <MovementDialog accounts={clientAccounts} today={today} />
        <TransferDialog accounts={clientAccounts} today={today} />
        <DollarTradeDialog
          accounts={clientAccounts}
          today={today}
          rates={{
            buy: hasRate ? Number(rate.usd_ars_buy) : null,
            sell: hasRate ? Number(rate.usd_ars_sell) : null,
          }}
        />
        <AdjustBalanceDialog accounts={clientAccounts} today={today} />
      </div>

      <Card>
        <CardContent className="space-y-3 pt-6">
          <form className="flex flex-wrap gap-3" method="get">
            <select name="cuenta" defaultValue={cuenta ?? ""} className={filterClass}>
              <option value="">Todas las cuentas</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <select name="categoria" defaultValue={categoria ?? ""} className={filterClass}>
              <option value="">Todas las categorías</option>
              {CATEGORIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
            <input type="month" name="mes" defaultValue={month} className={filterClass} />
            <Button type="submit" variant="secondary" size="sm">
              Filtrar
            </Button>
          </form>
          <p className="text-sm text-muted-foreground">
            Pesos: ingresos {formatMoney(totals.ARS.in, "ARS")} · egresos{" "}
            {formatMoney(totals.ARS.out, "ARS")}
            {" — "}Dólares: ingresos {formatMoney(totals.USD.in, "USD")} · egresos{" "}
            {formatMoney(totals.USD.out, "USD")}
            {" (sin transferencias ni cambios de moneda)"}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Cuenta</TableHead>
                <TableHead>Detalle</TableHead>
                <TableHead className="text-right">Monto</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {transactions.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                    No hay movimientos en este período.
                  </TableCell>
                </TableRow>
              )}
              {transactions.map((t) => {
                const kind = t.transfer_group_id
                  ? "Transferencia / cambio de moneda"
                  : categoryLabel(t.category);
                return (
                  <TableRow key={t.id}>
                    <TableCell className="whitespace-nowrap text-sm">{formatDate(t.tx_date)}</TableCell>
                    <TableCell>{t.account?.name ?? "—"}</TableCell>
                    <TableCell>
                      <div className="font-medium">{t.description ?? kind ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">
                        {kind}
                        {t.job_id && (
                          <>
                            {" · "}
                            <Link href={`/trabajos/${t.job_id}`} className="hover:underline">
                              Ver trabajo
                            </Link>
                          </>
                        )}
                      </div>
                    </TableCell>
                    <TableCell
                      className={`text-right font-medium whitespace-nowrap ${
                        t.direction === "in" ? "text-emerald-600" : "text-destructive"
                      }`}
                    >
                      {t.direction === "in" ? "+" : "−"}
                      {formatMoney(t.amount, t.currency)}
                    </TableCell>
                    <TableCell className="text-right">
                      {!t.job_id && (
                        <DeleteTransactionButton id={t.id} isGroup={t.transfer_group_id !== null} />
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
```

- [ ] **Step 2: Verificar todo**

Run: `npx vitest run && npx tsc --noEmit && npx eslint src`
Expected: tests pasan, sin errores.

- [ ] **Step 3: Commit**

```bash
git add "src/app/(app)/finanzas/page.tsx"
git commit -m "feat: pantalla de Finanzas con saldos, acciones y movimientos"
```

---

### Task 10: Verificación manual en la app (con el usuario)

Requiere `0007_finanzas.sql` aplicada.

- [ ] **Step 1:** En `/finanzas` aparecen las tres cuentas en 0. Con **Ajustar saldo**, cargar el saldo real de cada una → los saldos quedan bien y la lista muestra "Ajuste por conteo".
- [ ] **Step 2:** Volver a ajustar una cuenta con el mismo saldo → aviso "El saldo ya coincide".
- [ ] **Step 3:** Un egreso de prueba (categoría "Otro gasto") → baja el saldo; borrarlo → vuelve.
- [ ] **Step 4:** Una transferencia de Efectivo pesos a Personal Pay → baja uno y sube el otro; borrarla → ambos vuelven.
- [ ] **Step 5:** Comprar dólares de prueba (por ejemplo 10 USD) → baja la cuenta en pesos, sube Dólares billete; borrarla → vuelven.
- [ ] **Step 6:** Cargar un trabajo con dos cobros (uno en pesos, uno en USD con cotización propia) → total cobrado = suma; en Finanzas aparecen los dos ingresos con "Ver trabajo" y sin botón Borrar; los saldos subieron. Borrar el trabajo → los ingresos desaparecen y los saldos vuelven.
- [ ] **Step 7:** Si todo está bien, ofrecer merge de `finanzas` a `master`.
