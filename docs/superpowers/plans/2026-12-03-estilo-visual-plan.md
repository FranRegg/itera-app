# Estilo visual "Profesional azul" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aplicar el estilo "Profesional azul" a toda la app (tema, menú con íconos y sección activa, encabezados de página, tarjetas de resumen en Trabajos y Stock) sin cambiar comportamiento.

**Architecture:** Los colores cambian en los tokens CSS de `globals.css`, así todos los componentes shadcn los toman. Se agregan tres piezas en `src/components/layout` (`MainNav`, `PageHeader`, `StatCard`) y una función pura `isNavActive` testeada con vitest. Las páginas solo reemplazan su encabezado inline por `PageHeader`.

**Tech Stack:** Next.js 16 (App Router, Turbopack), Tailwind v4, shadcn (radix-nova), lucide-react, vitest (entorno node, solo `src/**/*.test.ts`).

Spec: `docs/superpowers/specs/2026-12-03-estilo-visual-design.md`. Rama: `estilo-visual`.

---

## File Structure

- Modify `src/app/globals.css` — tokens de `:root`.
- Modify `src/components/ui/card.tsx`, `src/components/ui/table.tsx` — sombra y estilo de tabla.
- Create `src/lib/nav-active.ts` + `src/lib/nav-active.test.ts` — lógica de ítem activo.
- Create `src/components/layout/main-nav.tsx` — menú (client).
- Create `src/components/layout/page-header.tsx` — encabezado de página.
- Create `src/components/layout/stat-card.tsx` — tarjeta de resumen.
- Modify `src/app/(app)/layout.tsx` — usar `MainNav`, fondo.
- Modify las páginas: `trabajos`, `stock`, `facturas`, `finanzas`, `recomendaciones`, `precios`, `importar-excel` (`page.tsx` de cada una).

---

### Task 1: Tema global

**Files:** Modify `src/app/globals.css` (bloque `:root`, solo estas líneas)

- [ ] **Step 1: Reemplazar tokens en `:root`** (dejar `.dark`, `--chart-*` y `--sidebar-*` como están)

```css
  --background: oklch(0.984 0.004 255);
  --foreground: oklch(0.279 0.041 260.031);
  --card: oklch(1 0 0);
  --card-foreground: oklch(0.279 0.041 260.031);
  --popover: oklch(1 0 0);
  --popover-foreground: oklch(0.279 0.041 260.031);
  --primary: oklch(0.546 0.245 262.881);
  --primary-foreground: oklch(0.985 0 0);
  --secondary: oklch(0.97 0.014 254.604);
  --secondary-foreground: oklch(0.488 0.243 264.376);
  --muted: oklch(0.968 0.007 247.896);
  --muted-foreground: oklch(0.554 0.046 257.417);
  --accent: oklch(0.97 0.014 254.604);
  --accent-foreground: oklch(0.488 0.243 264.376);
  --border: oklch(0.929 0.013 255.508);
  --input: oklch(0.929 0.013 255.508);
  --ring: oklch(0.546 0.245 262.881);
  --radius: 0.75rem;
```

- [ ] **Step 2: Commit**

```bash
git add src/app/globals.css
git commit -m "style: paleta profesional azul"
```

### Task 2: Card y Table

**Files:** Modify `src/components/ui/card.tsx`, `src/components/ui/table.tsx`

- [ ] **Step 1: Card** — en la clase de `Card`, reemplazar `ring-1 ring-foreground/10` por `shadow-sm shadow-slate-900/5 ring-1 ring-slate-900/5`.

- [ ] **Step 2: Table** — reemplazar las clases base:
  - `TableHeader`: `"[&_tr]:border-b"` → `"bg-muted/60 [&_tr]:border-b"`
  - `TableHead`: `"h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground [&:has([role=checkbox])]:pr-0"` → `"h-10 px-3 text-left align-middle text-xs font-medium tracking-wide whitespace-nowrap text-muted-foreground uppercase [&:has([role=checkbox])]:pr-0"`
  - `TableCell`: `"p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0"` → `"px-3 py-2.5 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0"`

- [ ] **Step 3: Commit**

```bash
git add src/components/ui/card.tsx src/components/ui/table.tsx
git commit -m "style: tarjetas con sombra y tablas más aireadas"
```

### Task 3: `isNavActive` (TDD)

**Files:** Create `src/lib/nav-active.ts`, `src/lib/nav-active.test.ts`

- [ ] **Step 1: Test**

```ts
import { describe, expect, it } from "vitest";
import { isNavActive } from "./nav-active";

describe("isNavActive", () => {
  it("activa la ruta exacta", () => {
    expect(isNavActive("/trabajos", "/trabajos")).toBe(true);
  });
  it("activa subrutas", () => {
    expect(isNavActive("/trabajos/123/editar", "/trabajos")).toBe(true);
  });
  it("no activa rutas que solo comparten prefijo de texto", () => {
    expect(isNavActive("/stockeo", "/stock")).toBe(false);
  });
  it("no activa otra sección", () => {
    expect(isNavActive("/stock", "/trabajos")).toBe(false);
  });
});
```

- [ ] **Step 2:** `npx vitest run src/lib/nav-active.test.ts` → FAIL (módulo no existe).

- [ ] **Step 3: Implementación**

```ts
/** Un ítem del menú está activo en su ruta y en cualquier subruta. */
export function isNavActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
```

- [ ] **Step 4:** `npx vitest run src/lib/nav-active.test.ts` → 4 passed.

- [ ] **Step 5: Commit**

```bash
git add src/lib/nav-active.ts src/lib/nav-active.test.ts
git commit -m "feat: detectar sección activa del menú"
```

### Task 4: `MainNav` y layout

**Files:** Create `src/components/layout/main-nav.tsx`; Modify `src/app/(app)/layout.tsx`

Los ítems viven en el client component porque los íconos (componentes) no se pueden pasar como props desde un server component.

- [ ] **Step 1: Crear `main-nav.tsx`**

```tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FileSpreadsheet,
  FileText,
  Lightbulb,
  Package,
  Tag,
  Wallet,
  Wrench,
} from "lucide-react";
import { isNavActive } from "@/lib/nav-active";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/stock", label: "Stock", icon: Package },
  { href: "/facturas", label: "Facturas", icon: FileText },
  { href: "/trabajos", label: "Trabajos", icon: Wrench },
  { href: "/finanzas", label: "Finanzas", icon: Wallet },
  { href: "/recomendaciones", label: "Recomendaciones", icon: Lightbulb },
  { href: "/precios", label: "Precios", icon: Tag },
  { href: "/importar-excel", label: "Importar Excel", icon: FileSpreadsheet },
];

export function MainNav({ className }: { className?: string }) {
  const pathname = usePathname();

  return (
    <nav className={cn("items-center gap-1 text-sm", className)}>
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const active = isNavActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition-colors",
              active
                ? "bg-accent font-semibold text-accent-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon className="size-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
```

- [ ] **Step 2: Layout** — en `src/app/(app)/layout.tsx`:
  - Borrar la constante `NAV_ITEMS` y el `import Link from "next/link";` (si ya no se usa).
  - Agregar `import { MainNav } from "@/components/layout/main-nav";`.
  - `className="min-h-screen bg-muted/20"` → `className="min-h-screen bg-background"`.
  - `<header className="border-b bg-background">` → `<header className="border-b bg-card">`.
  - Reemplazar el `<nav className="hidden items-center gap-4 text-sm sm:flex">…</nav>` de escritorio por `<MainNav className="hidden sm:flex" />`.
  - Reemplazar el `<nav className="flex items-center gap-4 overflow-x-auto px-4 py-2 text-sm sm:hidden">…</nav>` móvil por `<MainNav className="flex overflow-x-auto px-4 pb-2 sm:hidden" />`.

- [ ] **Step 3:** `npx tsc --noEmit` → sin errores.

- [ ] **Step 4: Commit**

```bash
git add src/components/layout/main-nav.tsx "src/app/(app)/layout.tsx"
git commit -m "feat: menú con íconos y sección activa"
```

### Task 5: `PageHeader` y `StatCard`

**Files:** Create `src/components/layout/page-header.tsx`, `src/components/layout/stat-card.tsx`

- [ ] **Step 1: `page-header.tsx`**

```tsx
import type { ReactNode } from "react";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <div className="text-sm text-muted-foreground">{description}</div>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
```

- [ ] **Step 2: `stat-card.tsx`**

```tsx
import { cn } from "@/lib/utils";

const TONES = {
  blue: "border-l-blue-600",
  green: "border-l-green-600",
  amber: "border-l-amber-600",
  red: "border-l-red-600",
  slate: "border-l-slate-400",
} as const;

export type StatTone = keyof typeof TONES;

export function StatCard({
  label,
  value,
  tone = "slate",
}: {
  label: string;
  value: string;
  tone?: StatTone;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border-l-[3px] bg-card p-4 shadow-sm shadow-slate-900/5 ring-1 ring-slate-900/5",
        TONES[tone],
      )}
    >
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}
```

- [ ] **Step 3:** `npx tsc --noEmit` → sin errores.

- [ ] **Step 4: Commit**

```bash
git add src/components/layout/page-header.tsx src/components/layout/stat-card.tsx
git commit -m "feat: encabezado de página y tarjeta de resumen"
```

### Task 6: Trabajos y Stock con tarjetas

**Files:** Modify `src/app/(app)/trabajos/page.tsx`, `src/app/(app)/stock/page.tsx`

- [ ] **Step 1: Trabajos** — agregar imports:

```tsx
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
```

Reemplazar todo el bloque `<div className="flex flex-wrap items-start justify-between gap-4">…</div>` del encabezado (h1, los dos `<p>` y el botón "+ Nuevo trabajo") por:

```tsx
      <PageHeader
        title="Trabajos"
        description={
          <>
            {jobs.length} trabajos{filtered && " (filtrados)"} · Mano de obra {money(totalLabor)}
          </>
        }
        actions={
          <Button asChild>
            <Link href="/trabajos/nuevo">+ Nuevo trabajo</Link>
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="En reparación" value={String(summary.inProgress)} tone="blue" />
        <StatCard label="Listos para retirar" value={String(summary.ready)} tone="green" />
        <StatCard label="Saldo pendiente" value={money(summary.pendingArs)} tone="amber" />
        <StatCard label="Total cobrado" value={money(totalCharged)} tone="slate" />
      </div>
```

- [ ] **Step 2: Stock** — mismos imports. Reemplazar el bloque `<div className="flex flex-wrap items-center justify-between gap-3">…</div>` (h1, `<p>` y botón "+ Nuevo artículo") por:

```tsx
      <PageHeader
        title="Stock"
        actions={
          <Button asChild>
            <Link href="/stock/nuevo">+ Nuevo artículo</Link>
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Artículos activos" value={String(articles.length)} tone="blue" />
        <StatCard
          label="Con stock bajo"
          value={String(lowStockCount)}
          tone={lowStockCount > 0 ? "red" : "slate"}
        />
      </div>
```

- [ ] **Step 3:** `npx tsc --noEmit` → sin errores (si `Badge` u otro import queda sin uso, no tocar: solo se quitó el encabezado).

- [ ] **Step 4: Commit**

```bash
git add "src/app/(app)/trabajos/page.tsx" "src/app/(app)/stock/page.tsx"
git commit -m "feat: tarjetas de resumen en Trabajos y Stock"
```

### Task 7: `PageHeader` en el resto de las secciones

**Files:** Modify `page.tsx` de `facturas`, `finanzas`, `recomendaciones`, `precios`, `importar-excel` (bajo `src/app/(app)/`). En cada uno agregar `import { PageHeader } from "@/components/layout/page-header";`.

- [ ] **Step 1: Facturas** — el bloque `<div className="flex flex-wrap items-center justify-between gap-3">` con h1 y botón pasa a:

```tsx
      <PageHeader
        title="Facturas"
        actions={
          <Button asChild>
            <Link href="/facturas/nueva">+ Nueva factura</Link>
          </Button>
        }
      />
```

- [ ] **Step 2: Finanzas** — `<h1 className="text-2xl font-semibold">Finanzas</h1>` → `<PageHeader title="Finanzas" />`.

- [ ] **Step 3: Recomendaciones** — el bloque `<div className="flex flex-wrap items-start justify-between gap-4">` pasa a:

```tsx
      <PageHeader
        title="Recomendaciones de compra"
        description={
          latest
            ? `Generada el ${dateTime.format(new Date(latest.generated_at))}`
            : "Todavía no hay recomendaciones."
        }
        actions={<RecommendationGenerator autoStart={isStale(latest?.generated_at ?? null)} />}
      />
```

- [ ] **Step 4: Precios** — el bloque `<div className="flex flex-wrap items-start justify-between gap-4">` pasa a:

```tsx
      <PageHeader
        title="Precios de proveedores"
        description={
          lastCheck ? `Última revisión: ${dateTime.format(new Date(lastCheck))}` : "Todavía no se revisó nada."
        }
        actions={sources.length > 0 && <PriceChecker autoStart={isCheckDue(lastChecks)} />}
      />
```

- [ ] **Step 5: Importar Excel** (client component; `PageHeader` no usa hooks, sirve igual):
  - `<h1 className="text-2xl font-semibold">Revisar Stock ({countLabel(stockRows)})</h1>` → `<PageHeader title={`Revisar Stock (${countLabel(stockRows)})`} />`
  - `<h1 className="text-2xl font-semibold">Revisar Trabajos ({countLabel(rows)})</h1>` → `<PageHeader title={`Revisar Trabajos (${countLabel(rows)})`} />`

- [ ] **Step 6:** `npx tsc --noEmit` → sin errores.

- [ ] **Step 7: Commit**

```bash
git add "src/app/(app)"
git commit -m "style: encabezado de página unificado"
```

### Task 8: Verificación

- [ ] **Step 1:** `npm test` → todos pasan (155 + 4 nuevos). `npx tsc --noEmit` → sin errores. `npm run lint` → sin errores nuevos.
- [ ] **Step 2: Prueba manual (usuario)** con `npm run dev`; si una pantalla se ve vieja, reiniciar el dev server. Revisar cada sección: colores azules, menú marca la sección activa (también en `/trabajos/[id]/editar`), tarjetas de Trabajos y Stock con los mismos números que antes, tablas y diálogos legibles, vista móvil del menú.
- [ ] **Step 3:** Con el OK del usuario: merge a `master`, push, borrar la rama.
