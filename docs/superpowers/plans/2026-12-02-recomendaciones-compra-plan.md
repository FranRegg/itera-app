# Recomendaciones de compra con IA — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pantalla `/recomendaciones` que genera (sola cada 7 días o con un botón) una lista de compras priorizada con IA, cortada por el presupuesto en pesos, con repuestos faltantes y alertas de precio.

**Architecture:** Funciones puras calculan estadísticas por artículo, alertas de precio y presupuesto; Gemini recibe esos datos más las descripciones de los trabajos y devuelve una salida con esquema fijo; otra función pura la revisa, calcula costos y marca el corte de presupuesto. El resultado se guarda en `ai_recommendations` (tabla existente).

**Tech Stack:** Next.js 16 (App Router, server actions), React 19, Supabase, `@google/genai` (`gemini-2.5-flash`), zod, Tailwind + shadcn/ui, vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-recomendaciones-compra-design.md`

**Notas para quien implemente:**
- No hay migraciones: `ai_recommendations` ya existe con RLS.
- vitest no resuelve `@/` en imports de valor: dentro de `src/lib/` usar rutas relativas; `import type` desde `@/` funciona. Los archivos con `import "server-only"` no se importan desde tests.
- Verificación: `npx vitest run`, `npx tsc --noEmit`, `npx eslint src`.
- Commits terminan con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Rama: `recomendaciones-compra` (ya creada, con el spec commiteado).

## Mapa de archivos

| Archivo | Acción | Responsabilidad |
|---|---|---|
| `src/lib/recommendations/types.ts` | Crear | Tipos compartidos |
| `src/lib/recommendations/article-stats.ts` (+ test) | Crear | Estadísticas por artículo, alertas de precio |
| `src/lib/recommendations/finalize.ts` (+ test) | Crear | Presupuesto, revisión de la salida de la IA, costos, corte |
| `src/lib/recommendations/advisor-prompt.ts` (+ test) | Crear | Texto del prompt y validación de la respuesta (zod) |
| `src/lib/recommendations/stale.ts` (+ test) | Crear | ¿La última recomendación tiene más de 7 días? |
| `src/lib/ai/gemini/purchase-advisor.ts` | Crear | Llamada a Gemini con esquema |
| `src/lib/services/recommendations.ts` | Crear | Leer datos, generar, guardar, listar |
| `src/app/(app)/recomendaciones/actions.ts` | Crear | `generateRecommendationAction` |
| `src/components/recommendations/recommendation-generator.tsx` | Crear | Botón + generación automática |
| `src/components/recommendations/recommendation-view.tsx` | Crear | Vista de una recomendación |
| `src/app/(app)/recomendaciones/page.tsx` | Reemplazar | Pantalla |

---

### Task 1: Tipos y estadísticas por artículo

**Files:**
- Create: `src/lib/recommendations/types.ts`
- Create: `src/lib/recommendations/article-stats.ts`
- Test: `src/lib/recommendations/article-stats.test.ts`

- [ ] **Step 1: Escribir los tipos**

`src/lib/recommendations/types.ts`:

```ts
import type { Currency } from "@/lib/supabase/types";

export type Priority = "urgente" | "conviene" | "puede_esperar";

export type PricePoint = { amount: number; currency: Currency; usd: number | null; date: string };

export type ArticleStats = {
  id: string;
  name: string;
  stock: number;
  purchases12m: number;
  unitsBought12m: number;
  lastPrice: PricePoint | null;
  previousPrice: PricePoint | null;
  consumed90d: number;
  consumed365d: number;
};

export type PriceAlert = {
  articleId: string;
  name: string;
  previous: { amount: number; currency: Currency };
  last: { amount: number; currency: Currency };
  changePct: number;
};

/** Lo que devuelve Gemini (ya validado con zod). */
export type AdvisorOutput = {
  summary: string;
  items: { article_id: string; quantity: number; priority: Priority; reason: string }[];
  missing: { description: string; jobs_count: number; reason: string }[];
};

/** Lo que se le manda a Gemini; se guarda como input_snapshot. */
export type AdvisorInput = {
  today: string;
  budgetArs: number;
  dolarVenta: number | null;
  articles: ArticleStats[];
  jobs: { date: string; description: string }[];
};

export type RecommendationLine = {
  articleId: string;
  name: string;
  stock: number;
  quantity: number;
  priority: Priority;
  reason: string;
  unitCost: { amount: number; currency: Currency } | null;
  costArs: number | null;
  withinBudget: boolean;
};

/** Resultado final ya revisado; se guarda como output. */
export type RecommendationResult = {
  summary: string;
  budgetArs: number;
  dolarVenta: number | null;
  lines: RecommendationLine[];
  missing: AdvisorOutput["missing"];
  priceAlerts: PriceAlert[];
  discarded: number;
};
```

- [ ] **Step 2: Escribir los tests**

`src/lib/recommendations/article-stats.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { buildArticleStats, priceAlerts, type MovementInput } from "./article-stats";

const articles = [
  { id: "a1", name: "Batería iPhone 11", stock_actual: 2 },
  { id: "a2", name: "Módulo iPhone 13", stock_actual: 1 },
  { id: "a3", name: "Pin de carga", stock_actual: 4 },
];

function purchase(
  article_id: string,
  movement_date: string,
  quantity: number,
  unit_price: number,
  currency: "ARS" | "USD",
  unit_price_usd: number
): MovementInput {
  return { article_id, type: "purchase", quantity_delta: quantity, unit_price, currency, unit_price_usd, movement_date };
}

const movements: MovementInput[] = [
  purchase("a1", "2025-06-01", 3, 8, "USD", 8),
  purchase("a1", "2026-03-01", 5, 10, "USD", 10),
  purchase("a1", "2026-10-01", 5, 12, "USD", 12),
  {
    article_id: "a1",
    type: "job_consumption",
    quantity_delta: -1,
    unit_price: null,
    currency: null,
    unit_price_usd: null,
    movement_date: "2026-11-20",
  },
  purchase("a2", "2026-05-01", 1, 50000, "ARS", 40),
  purchase("a2", "2026-11-01", 1, 45, "USD", 45),
];

describe("buildArticleStats", () => {
  const stats = buildArticleStats(articles, movements, "2026-12-02");

  it("resume las compras del último año y los dos últimos precios", () => {
    expect(stats.find((s) => s.id === "a1")).toEqual({
      id: "a1",
      name: "Batería iPhone 11",
      stock: 2,
      purchases12m: 2,
      unitsBought12m: 10,
      lastPrice: { amount: 12, currency: "USD", usd: 12, date: "2026-10-01" },
      previousPrice: { amount: 10, currency: "USD", usd: 10, date: "2026-03-01" },
      consumed90d: 1,
      consumed365d: 1,
    });
  });

  it("un artículo sin movimientos queda en cero y sin precios", () => {
    expect(stats.find((s) => s.id === "a3")).toMatchObject({
      purchases12m: 0,
      unitsBought12m: 0,
      lastPrice: null,
      previousPrice: null,
      consumed90d: 0,
      consumed365d: 0,
    });
  });

  it("una devolución por trabajo borrado descuenta el consumo", () => {
    const withReturn = buildArticleStats(
      articles,
      [
        { article_id: "a3", type: "job_consumption", quantity_delta: -2, unit_price: null, currency: null, unit_price_usd: null, movement_date: "2026-11-01" },
        { article_id: "a3", type: "return", quantity_delta: 1, unit_price: null, currency: null, unit_price_usd: null, movement_date: "2026-11-02" },
      ],
      "2026-12-02"
    );
    expect(withReturn.find((s) => s.id === "a3")?.consumed90d).toBe(1);
  });
});

describe("priceAlerts", () => {
  const stats = buildArticleStats(articles, movements, "2026-12-02");

  it("avisa subas: misma moneda directo, monedas distintas en USD", () => {
    expect(priceAlerts(stats)).toEqual([
      {
        articleId: "a1",
        name: "Batería iPhone 11",
        previous: { amount: 10, currency: "USD" },
        last: { amount: 12, currency: "USD" },
        changePct: 20,
      },
      {
        articleId: "a2",
        name: "Módulo iPhone 13",
        previous: { amount: 50000, currency: "ARS" },
        last: { amount: 45, currency: "USD" },
        changePct: 12.5,
      },
    ]);
  });

  it("ignora las bajas de precio", () => {
    const down = buildArticleStats(
      articles,
      [purchase("a1", "2026-01-01", 1, 12, "USD", 12), purchase("a1", "2026-02-01", 1, 10, "USD", 10)],
      "2026-12-02"
    );
    expect(priceAlerts(down)).toEqual([]);
  });
});
```

- [ ] **Step 3: Correr y ver que fallen**

Run: `npx vitest run src/lib/recommendations/article-stats.test.ts`
Expected: FAIL — `Cannot find module './article-stats'`.

- [ ] **Step 4: Implementar**

`src/lib/recommendations/article-stats.ts`:

```ts
import type { Currency } from "@/lib/supabase/types";
import type { ArticleStats, PriceAlert, PricePoint } from "./types";

export type MovementInput = {
  article_id: string;
  type: string;
  quantity_delta: number;
  unit_price: number | null;
  currency: Currency | null;
  unit_price_usd: number | null;
  movement_date: string;
};

/** Fecha AAAA-MM-DD de `days` días antes de `iso`. */
function daysBefore(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/** Consumo neto: lo usado en trabajos y ventas menos lo devuelto por trabajos borrados. */
function consumptionSince(movements: MovementInput[], from: string): number {
  let total = 0;
  for (const m of movements) {
    if (m.movement_date < from) continue;
    if ((m.type === "job_consumption" || m.type === "sale") && m.quantity_delta < 0) total -= m.quantity_delta;
    if (m.type === "return" && m.quantity_delta > 0) total -= m.quantity_delta;
  }
  return Math.max(0, total);
}

export function buildArticleStats(
  articles: { id: string; name: string; stock_actual: number }[],
  movements: MovementInput[],
  today: string
): ArticleStats[] {
  const byArticle = new Map<string, MovementInput[]>();
  for (const m of movements) {
    const list = byArticle.get(m.article_id) ?? [];
    list.push(m);
    byArticle.set(m.article_id, list);
  }
  const from365 = daysBefore(today, 365);
  const from90 = daysBefore(today, 90);

  return articles.map((article) => {
    const own = byArticle.get(article.id) ?? [];
    const purchases = own.filter((m) => m.type === "purchase");
    const recent = purchases.filter((m) => m.movement_date >= from365);
    const priced: PricePoint[] = purchases
      .filter((m) => m.unit_price !== null && m.currency !== null)
      .sort((a, b) => (a.movement_date < b.movement_date ? 1 : a.movement_date > b.movement_date ? -1 : 0))
      .map((m) => ({
        amount: m.unit_price as number,
        currency: m.currency as Currency,
        usd: m.unit_price_usd,
        date: m.movement_date,
      }));

    return {
      id: article.id,
      name: article.name,
      stock: article.stock_actual,
      purchases12m: recent.length,
      unitsBought12m: recent.reduce((sum, m) => sum + m.quantity_delta, 0),
      lastPrice: priced[0] ?? null,
      previousPrice: priced[1] ?? null,
      consumed90d: consumptionSince(own, from90),
      consumed365d: consumptionSince(own, from365),
    };
  });
}

/** Subas entre el último precio de compra y el anterior. */
export function priceAlerts(stats: ArticleStats[]): PriceAlert[] {
  const alerts: PriceAlert[] = [];
  for (const s of stats) {
    const last = s.lastPrice;
    const prev = s.previousPrice;
    if (!last || !prev) continue;

    let before: number | null;
    let after: number | null;
    if (last.currency === prev.currency) {
      before = prev.amount;
      after = last.amount;
    } else {
      before = prev.usd;
      after = last.usd;
    }
    if (before === null || after === null || !(before > 0) || !(after > before)) continue;

    alerts.push({
      articleId: s.id,
      name: s.name,
      previous: { amount: prev.amount, currency: prev.currency },
      last: { amount: last.amount, currency: last.currency },
      changePct: Math.round(((after - before) / before) * 1000) / 10,
    });
  }
  return alerts;
}
```

- [ ] **Step 5: Correr y ver que pasen**

Run: `npx vitest run src/lib/recommendations`
Expected: PASS (5 tests).

- [ ] **Step 6: Commit**

```bash
git add src/lib/recommendations
git commit -m "feat: estadísticas por artículo y alertas de precio para recomendaciones"
```

---

### Task 2: Revisión de la salida, costos y presupuesto (`finalize`)

**Files:**
- Create: `src/lib/recommendations/finalize.ts`
- Test: `src/lib/recommendations/finalize.test.ts`

- [ ] **Step 1: Escribir los tests**

```ts
import { describe, expect, it } from "vitest";
import { budgetArs, finalizeRecommendation } from "./finalize";
import type { ArticleStats } from "./types";

function stat(id: string, name: string, stock: number, lastPrice: ArticleStats["lastPrice"]): ArticleStats {
  return {
    id,
    name,
    stock,
    purchases12m: 0,
    unitsBought12m: 0,
    lastPrice,
    previousPrice: null,
    consumed90d: 0,
    consumed365d: 0,
  };
}

const stats = [
  stat("a1", "Batería iPhone 11", 2, { amount: 12, currency: "USD", usd: 12, date: "2026-10-01" }),
  stat("a2", "Módulo iPhone 13", 1, { amount: 50000, currency: "ARS", usd: 40, date: "2026-05-01" }),
  stat("a3", "Pin de carga", 4, null),
];

describe("budgetArs", () => {
  it("suma solo las cuentas en pesos", () => {
    expect(
      budgetArs([
        { currency: "ARS", balance: 100 },
        { currency: "ARS", balance: 200 },
        { currency: "USD", balance: 50 },
      ])
    ).toBe(300);
  });
});

describe("finalizeRecommendation", () => {
  const result = finalizeRecommendation({
    output: {
      summary: "Resumen",
      items: [
        { article_id: "a2", quantity: 2, priority: "conviene", reason: "r2" },
        { article_id: "a1", quantity: 3, priority: "urgente", reason: "r1" },
        { article_id: "zz", quantity: 1, priority: "urgente", reason: "no existe" },
        { article_id: "a1", quantity: 1, priority: "conviene", reason: "repetido" },
        { article_id: "a3", quantity: 0, priority: "conviene", reason: "cantidad 0" },
        { article_id: "a3", quantity: 1, priority: "puede_esperar", reason: "r3" },
      ],
      missing: [
        { description: "Pantalla Samsung A32", jobs_count: 6, reason: "6 trabajos" },
        { description: " ", jobs_count: 2, reason: "vacío" },
      ],
    },
    stats,
    budgetArs: 100000,
    dolarVenta: 1000,
    priceAlerts: [],
  });

  it("descarta artículos inexistentes, repetidos y cantidades inválidas", () => {
    expect(result.lines.map((l) => l.articleId)).toEqual(["a1", "a2", "a3"]);
    expect(result.discarded).toBe(3);
  });

  it("ordena por prioridad, calcula costos y corta por presupuesto", () => {
    expect(result.lines).toEqual([
      {
        articleId: "a1",
        name: "Batería iPhone 11",
        stock: 2,
        quantity: 3,
        priority: "urgente",
        reason: "r1",
        unitCost: { amount: 12, currency: "USD" },
        costArs: 36000,
        withinBudget: true,
      },
      {
        articleId: "a2",
        name: "Módulo iPhone 13",
        stock: 1,
        quantity: 2,
        priority: "conviene",
        reason: "r2",
        unitCost: { amount: 50000, currency: "ARS" },
        costArs: 100000,
        withinBudget: false,
      },
      {
        articleId: "a3",
        name: "Pin de carga",
        stock: 4,
        quantity: 1,
        priority: "puede_esperar",
        reason: "r3",
        unitCost: null,
        costArs: null,
        withinBudget: false,
      },
    ]);
  });

  it("descarta faltantes sin descripción", () => {
    expect(result.missing).toEqual([{ description: "Pantalla Samsung A32", jobs_count: 6, reason: "6 trabajos" }]);
  });

  it("sin dólar venta, un costo en USD queda desconocido", () => {
    const noRate = finalizeRecommendation({
      output: { summary: "", items: [{ article_id: "a1", quantity: 1, priority: "urgente", reason: "" }], missing: [] },
      stats,
      budgetArs: 0,
      dolarVenta: null,
      priceAlerts: [],
    });
    expect(noRate.lines[0].costArs).toBeNull();
    expect(noRate.lines[0].withinBudget).toBe(true);
  });
});
```

- [ ] **Step 2: Correr y ver que fallen**

Run: `npx vitest run src/lib/recommendations/finalize.test.ts`
Expected: FAIL — `Cannot find module './finalize'`.

- [ ] **Step 3: Implementar**

`src/lib/recommendations/finalize.ts`:

```ts
import type { Currency } from "@/lib/supabase/types";
import type {
  AdvisorOutput,
  ArticleStats,
  PriceAlert,
  Priority,
  RecommendationLine,
  RecommendationResult,
} from "./types";

const PRIORITY_ORDER: Record<Priority, number> = { urgente: 0, conviene: 1, puede_esperar: 2 };

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Plata disponible para comprar: los saldos de las cuentas en pesos. */
export function budgetArs(accounts: { currency: Currency; balance: number }[]): number {
  return round2(accounts.filter((a) => a.currency === "ARS").reduce((sum, a) => sum + a.balance, 0));
}

/**
 * Revisa lo que devolvió la IA (artículos existentes, sin repetir, cantidades
 * válidas), calcula el costo de cada fila con el último precio de compra y
 * marca hasta dónde alcanza el presupuesto. La plata la calcula el sistema.
 */
export function finalizeRecommendation(input: {
  output: AdvisorOutput;
  stats: ArticleStats[];
  budgetArs: number;
  dolarVenta: number | null;
  priceAlerts: PriceAlert[];
}): RecommendationResult {
  const byId = new Map(input.stats.map((s) => [s.id, s]));
  const seen = new Set<string>();
  let discarded = 0;
  const lines: Omit<RecommendationLine, "withinBudget">[] = [];

  for (const item of input.output.items) {
    const stat = byId.get(item.article_id);
    const quantity = Math.round(item.quantity);
    if (!stat || seen.has(item.article_id) || !Number.isFinite(quantity) || quantity < 1) {
      discarded++;
      continue;
    }
    seen.add(item.article_id);

    const price = stat.lastPrice;
    let costArs: number | null = null;
    if (price) {
      if (price.currency === "ARS") costArs = round2(price.amount * quantity);
      else if (input.dolarVenta !== null) costArs = round2(price.amount * quantity * input.dolarVenta);
    }

    lines.push({
      articleId: stat.id,
      name: stat.name,
      stock: stat.stock,
      quantity,
      priority: item.priority,
      reason: item.reason.trim(),
      unitCost: price ? { amount: price.amount, currency: price.currency } : null,
      costArs,
    });
  }

  // sort es estable: dentro de la misma prioridad queda el orden de la IA.
  lines.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);

  let accumulated = 0;
  const withBudget = lines.map((line) => {
    accumulated += line.costArs ?? 0;
    return { ...line, withinBudget: accumulated <= input.budgetArs };
  });

  return {
    summary: input.output.summary.trim(),
    budgetArs: input.budgetArs,
    dolarVenta: input.dolarVenta,
    lines: withBudget,
    missing: input.output.missing
      .map((m) => ({ ...m, description: m.description.trim(), reason: m.reason.trim() }))
      .filter((m) => m.description !== "" && m.jobs_count >= 1),
    priceAlerts: input.priceAlerts,
    discarded,
  };
}
```

- [ ] **Step 4: Correr y ver que pasen**

Run: `npx vitest run src/lib/recommendations`
Expected: PASS (todos los de `article-stats` y `finalize`).

- [ ] **Step 5: Commit**

```bash
git add src/lib/recommendations/finalize.ts src/lib/recommendations/finalize.test.ts
git commit -m "feat: revisión de la salida de la IA, costos y corte por presupuesto"
```

---

### Task 3: Prompt, validación de la respuesta y vigencia

**Files:**
- Create: `src/lib/recommendations/advisor-prompt.ts`
- Test: `src/lib/recommendations/advisor-prompt.test.ts`
- Create: `src/lib/recommendations/stale.ts`
- Test: `src/lib/recommendations/stale.test.ts`

- [ ] **Step 1: Escribir los tests**

`src/lib/recommendations/advisor-prompt.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { buildAdvisorPrompt, parseAdvisorResponse } from "./advisor-prompt";

describe("buildAdvisorPrompt", () => {
  it("incluye artículos, trabajos, presupuesto y cotización", () => {
    const prompt = buildAdvisorPrompt({
      today: "2026-12-02",
      budgetArs: 450000,
      dolarVenta: 1200,
      articles: [
        {
          id: "a1",
          name: "Batería iPhone 11",
          stock: 2,
          purchases12m: 2,
          unitsBought12m: 10,
          lastPrice: { amount: 12, currency: "USD", usd: 12, date: "2026-10-01" },
          previousPrice: null,
          consumed90d: 1,
          consumed365d: 1,
        },
      ],
      jobs: [{ date: "2026-11-30", description: "Cambio de batería iPhone 11" }],
    });
    expect(prompt).toContain('"id":"a1"');
    expect(prompt).toContain("2026-11-30: Cambio de batería iPhone 11");
    expect(prompt).toContain("450000");
    expect(prompt).toContain("1200");
  });
});

describe("parseAdvisorResponse", () => {
  it("acepta una respuesta válida y completa listas faltantes", () => {
    expect(
      parseAdvisorResponse(
        JSON.stringify({
          summary: "Ok",
          items: [{ article_id: "a1", quantity: 3, priority: "urgente", reason: "r" }],
        })
      )
    ).toEqual({
      summary: "Ok",
      items: [{ article_id: "a1", quantity: 3, priority: "urgente", reason: "r" }],
      missing: [],
    });
  });

  it("rechaza una prioridad desconocida", () => {
    expect(() =>
      parseAdvisorResponse(
        JSON.stringify({ summary: "", items: [{ article_id: "a1", quantity: 1, priority: "ya", reason: "" }] })
      )
    ).toThrow();
  });
});
```

`src/lib/recommendations/stale.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { isStale } from "./stale";

const now = Date.parse("2026-12-10T12:00:00Z");

describe("isStale", () => {
  it("sin recomendación hay que generar", () => {
    expect(isStale(null, now)).toBe(true);
  });

  it("con menos de 7 días no", () => {
    expect(isStale("2026-12-04T12:00:00Z", now)).toBe(false);
  });

  it("con más de 7 días sí", () => {
    expect(isStale("2026-12-03T11:00:00Z", now)).toBe(true);
  });
});
```

- [ ] **Step 2: Correr y ver que fallen**

Run: `npx vitest run src/lib/recommendations/advisor-prompt.test.ts src/lib/recommendations/stale.test.ts`
Expected: FAIL — módulos inexistentes.

- [ ] **Step 3: Implementar `advisor-prompt.ts`**

```ts
import { z } from "zod";
import type { AdvisorInput, AdvisorOutput } from "./types";

const outputSchema = z.object({
  summary: z.string(),
  items: z
    .array(
      z.object({
        article_id: z.string(),
        quantity: z.number(),
        priority: z.enum(["urgente", "conviene", "puede_esperar"]),
        reason: z.string(),
      })
    )
    .default([]),
  missing: z
    .array(z.object({ description: z.string(), jobs_count: z.number(), reason: z.string() }))
    .default([]),
});

/** Valida el JSON de Gemini. Tira si no tiene la forma esperada. */
export function parseAdvisorResponse(jsonText: string): AdvisorOutput {
  return outputSchema.parse(JSON.parse(jsonText));
}

export function buildAdvisorPrompt(input: AdvisorInput): string {
  const articles = input.articles
    .map((a) =>
      JSON.stringify({
        id: a.id,
        nombre: a.name,
        stock: a.stock,
        compras_12m: a.purchases12m,
        unidades_compradas_12m: a.unitsBought12m,
        ultimo_precio: a.lastPrice ? `${a.lastPrice.currency} ${a.lastPrice.amount} (${a.lastPrice.date})` : null,
        consumo_real_90d: a.consumed90d,
        consumo_real_12m: a.consumed365d,
      })
    )
    .join("\n");
  const jobs = input.jobs.map((j) => `${j.date}: ${j.description}`).join("\n");

  return `Sos el asesor de compras de un taller de reparación de iPhones y PCs en Argentina.
Hoy es ${input.today}. Tienen ${input.budgetArs} pesos disponibles para comprar repuestos.
Dólar venta de hoy: ${input.dolarVenta ?? "desconocido"}.

Cómo deducir la demanda: el consumo real registrado es reciente y escaso, así que
estimá cuánto se usa cada repuesto leyendo las descripciones de los trabajos del
último año (por ejemplo "cambio de batería iPhone 11" usa una batería de iPhone 11)
y mirando qué artículos se compran seguido. Si hay consumo real, dale más peso.

Qué devolver:
- "items": artículos del stock para comprar. Usá SOLO ids de la lista de artículos.
  "quantity" en unidades, para cubrir uno o dos meses de trabajo. "priority":
  "urgente" (se usa seguido y queda poco o nada), "conviene" o "puede_esperar".
  "reason": una línea concreta, con números (trabajos que lo usaron, stock que queda).
  No incluyas artículos que no hace falta reponer.
- "missing": repuestos que aparecen varias veces en los trabajos y no están en la
  lista de artículos. "description" del repuesto, "jobs_count" cantidad de trabajos
  que lo mencionan, "reason" una línea.
- "summary": 3 a 5 líneas en español rioplatense con lo más importante. No calcules
  totales de plata: los calcula el sistema.

Artículos (uno por línea, JSON):
${articles}

Trabajos del último año (fecha: descripción):
${jobs}`;
}
```

- [ ] **Step 4: Implementar `stale.ts`**

```ts
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** True si no hay recomendación o la última tiene más de 7 días. */
export function isStale(generatedAt: string | null, nowMs: number = Date.now()): boolean {
  if (generatedAt === null) return true;
  return nowMs - Date.parse(generatedAt) > WEEK_MS;
}
```

- [ ] **Step 5: Correr y ver que pasen**

Run: `npx vitest run src/lib/recommendations`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/recommendations
git commit -m "feat: prompt del asesor de compras, validación de la respuesta y vigencia"
```

---

### Task 4: Gemini, servicio y server action

**Files:**
- Create: `src/lib/ai/gemini/purchase-advisor.ts`
- Create: `src/lib/services/recommendations.ts`
- Create: `src/app/(app)/recomendaciones/actions.ts`

- [ ] **Step 1: Llamada a Gemini**

`src/lib/ai/gemini/purchase-advisor.ts`:

```ts
import "server-only";
import { Type } from "@google/genai";
import { getGeminiClient } from "./client";
import { buildAdvisorPrompt, parseAdvisorResponse } from "@/lib/recommendations/advisor-prompt";
import type { AdvisorInput, AdvisorOutput } from "@/lib/recommendations/types";

export const ADVISOR_MODEL = "gemini-2.5-flash";

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          article_id: { type: Type.STRING },
          quantity: { type: Type.INTEGER },
          priority: { type: Type.STRING, enum: ["urgente", "conviene", "puede_esperar"] },
          reason: { type: Type.STRING },
        },
        required: ["article_id", "quantity", "priority", "reason"],
      },
    },
    missing: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING },
          jobs_count: { type: Type.INTEGER },
          reason: { type: Type.STRING },
        },
        required: ["description", "jobs_count", "reason"],
      },
    },
  },
  required: ["summary", "items", "missing"],
};

export async function advisePurchases(input: AdvisorInput): Promise<AdvisorOutput> {
  const client = getGeminiClient();
  const response = await client.models.generateContent({
    model: ADVISOR_MODEL,
    contents: [{ role: "user", parts: [{ text: buildAdvisorPrompt(input) }] }],
    config: {
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  });
  return parseAdvisorResponse(response.text ?? "{}");
}
```

- [ ] **Step 2: Servicio**

`src/lib/services/recommendations.ts`:

```ts
import "server-only";
import { createClient } from "@/lib/supabase/server";
import { listAccounts } from "@/lib/services/finance";
import { getTodayExchangeRate } from "@/lib/fx/get-rate";
import { todayInArgentina } from "@/lib/dates";
import { buildArticleStats, priceAlerts, type MovementInput } from "@/lib/recommendations/article-stats";
import { budgetArs, finalizeRecommendation } from "@/lib/recommendations/finalize";
import { ADVISOR_MODEL, advisePurchases } from "@/lib/ai/gemini/purchase-advisor";
import type { AdvisorInput, RecommendationResult } from "@/lib/recommendations/types";

export type SavedRecommendation = {
  id: string;
  generated_at: string;
  model: string;
  output: RecommendationResult;
};

function toNumberOrNull(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

async function loadAdvisorInput(): Promise<AdvisorInput> {
  const supabase = await createClient();
  const today = todayInArgentina();
  const yearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;

  const [articlesRes, movementsRes, jobsRes, accounts, rate] = await Promise.all([
    supabase.from("articles").select("id, name, stock_actual").eq("is_active", true).order("name"),
    supabase
      .from("stock_movements")
      .select("article_id, type, quantity_delta, unit_price, currency, unit_price_usd, movement_date")
      .in("type", ["purchase", "job_consumption", "sale", "return"]),
    supabase
      .from("jobs")
      .select("job_date, description")
      .gte("job_date", yearAgo)
      .not("description", "is", null)
      .order("job_date", { ascending: false }),
    listAccounts(),
    getTodayExchangeRate(),
  ]);
  if (articlesRes.error) throw articlesRes.error;
  if (movementsRes.error) throw movementsRes.error;
  if (jobsRes.error) throw jobsRes.error;

  const movements: MovementInput[] = movementsRes.data.map((m) => ({
    article_id: m.article_id,
    type: m.type,
    quantity_delta: Number(m.quantity_delta),
    unit_price: toNumberOrNull(m.unit_price),
    currency: m.currency,
    unit_price_usd: toNumberOrNull(m.unit_price_usd),
    movement_date: m.movement_date,
  }));
  const articles = articlesRes.data.map((a) => ({ ...a, stock_actual: Number(a.stock_actual) }));

  return {
    today,
    budgetArs: budgetArs(accounts),
    // "fallback" es un valor de emergencia, no una cotización real.
    dolarVenta: rate.source === "fallback" ? null : Number(rate.usd_ars_sell),
    articles: buildArticleStats(articles, movements, today),
    jobs: jobsRes.data.map((j) => ({ date: j.job_date, description: j.description as string })),
  };
}

/** Junta los datos, consulta a Gemini, revisa el resultado y lo guarda. */
export async function generateRecommendation(): Promise<void> {
  const input = await loadAdvisorInput();
  const output = await advisePurchases(input);
  const result = finalizeRecommendation({
    output,
    stats: input.articles,
    budgetArs: input.budgetArs,
    dolarVenta: input.dolarVenta,
    priceAlerts: priceAlerts(input.articles),
  });

  const supabase = await createClient();
  const { error } = await supabase
    .from("ai_recommendations")
    .insert({ input_snapshot: input, output: result, model: ADVISOR_MODEL });
  if (error) throw error;
}

/** Las últimas recomendaciones, de la más nueva a la más vieja. */
export async function listRecommendations(limit = 10): Promise<SavedRecommendation[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ai_recommendations")
    .select("id, generated_at, model, output")
    .order("generated_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data as SavedRecommendation[];
}
```

- [ ] **Step 3: Server action**

`src/app/(app)/recomendaciones/actions.ts`:

```ts
"use server";

import { revalidatePath } from "next/cache";
import { generateRecommendation } from "@/lib/services/recommendations";

export async function generateRecommendationAction(): Promise<{ error: string | null }> {
  try {
    await generateRecommendation();
  } catch (err) {
    console.error("[recomendaciones] no se pudo generar:", err);
    return { error: "No se pudo generar la recomendación. Probá de nuevo." };
  }
  revalidatePath("/recomendaciones");
  return { error: null };
}
```

- [ ] **Step 4: Verificar**

Run: `npx tsc --noEmit && npx eslint src/lib "src/app/(app)/recomendaciones"`
Expected: sin errores.

- [ ] **Step 5: Commit**

```bash
git add src/lib/ai/gemini/purchase-advisor.ts src/lib/services/recommendations.ts "src/app/(app)/recomendaciones/actions.ts"
git commit -m "feat: generar y guardar recomendaciones de compra con Gemini"
```

---

### Task 5: Pantalla

**Files:**
- Create: `src/components/recommendations/recommendation-generator.tsx`
- Create: `src/components/recommendations/recommendation-view.tsx`
- Replace: `src/app/(app)/recomendaciones/page.tsx`

- [ ] **Step 1: Generador (botón + automático)**

`src/components/recommendations/recommendation-generator.tsx`:

```tsx
"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { generateRecommendationAction } from "@/app/(app)/recomendaciones/actions";

/** Botón "Generar de nuevo"; con autoStart genera solo al abrir la página. */
export function RecommendationGenerator({ autoStart }: { autoStart: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const generate = useCallback(() => {
    startTransition(async () => {
      setError(null);
      const result = await generateRecommendationAction();
      if (result.error) setError(result.error);
    });
  }, []);

  useEffect(() => {
    // El ref evita una segunda generación (StrictMode monta dos veces en desarrollo).
    if (autoStart && !started.current) {
      started.current = true;
      generate();
    }
  }, [autoStart, generate]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button onClick={generate} disabled={pending}>
        {pending ? "Generando recomendación…" : "Generar de nuevo"}
      </Button>
      {pending && (
        <span className="text-sm text-muted-foreground">Puede tardar unos segundos.</span>
      )}
      {error && <span className="text-sm text-destructive">{error}</span>}
    </div>
  );
}
```

- [ ] **Step 2: Vista de una recomendación**

`src/components/recommendations/recommendation-view.tsx`:

```tsx
import Link from "next/link";
import { Fragment } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney } from "@/lib/finance/format";
import type { Priority, RecommendationResult } from "@/lib/recommendations/types";

const PRIORITY_LABEL: Record<Priority, string> = {
  urgente: "Urgente",
  conviene: "Conviene",
  puede_esperar: "Puede esperar",
};

const PRIORITY_VARIANT: Record<Priority, "destructive" | "default" | "secondary"> = {
  urgente: "destructive",
  conviene: "default",
  puede_esperar: "secondary",
};

export function RecommendationView({ result }: { result: RecommendationResult }) {
  const firstOutside = result.lines.findIndex((l) => !l.withinBudget);
  const totalWithin = result.lines
    .filter((l) => l.withinBudget)
    .reduce((sum, l) => sum + (l.costArs ?? 0), 0);

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-2 pt-6">
          <p className="whitespace-pre-line">{result.summary}</p>
          <p className="text-sm text-muted-foreground">
            Presupuesto (Efectivo pesos + Personal Pay): {formatMoney(result.budgetArs, "ARS")}
            {result.dolarVenta !== null && ` · Dólar venta ${result.dolarVenta}`}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Lista de compras</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Prioridad</TableHead>
                <TableHead>Artículo</TableHead>
                <TableHead className="text-right">Stock</TableHead>
                <TableHead className="text-right">Comprar</TableHead>
                <TableHead className="text-right">Costo estimado</TableHead>
                <TableHead>Motivo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.lines.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-6 text-center text-muted-foreground">
                    No hace falta reponer nada por ahora.
                  </TableCell>
                </TableRow>
              )}
              {result.lines.map((line, i) => (
                <Fragment key={line.articleId}>
                  {i === firstOutside && (
                    <TableRow>
                      <TableCell colSpan={6} className="bg-muted text-center text-sm font-medium">
                        Hasta acá alcanza el presupuesto ({formatMoney(totalWithin, "ARS")}). Lo que
                        sigue no entra con la plata actual.
                      </TableCell>
                    </TableRow>
                  )}
                  <TableRow className={line.withinBudget ? "" : "text-muted-foreground"}>
                    <TableCell>
                      <Badge variant={PRIORITY_VARIANT[line.priority]}>
                        {PRIORITY_LABEL[line.priority]}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Link href={`/stock/${line.articleId}`} className="hover:underline">
                        {line.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right">{line.stock}</TableCell>
                    <TableCell className="text-right">{line.quantity}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {line.unitCost === null ? (
                        "Sin precio"
                      ) : (
                        <>
                          <div>{formatMoney(line.unitCost.amount * line.quantity, line.unitCost.currency)}</div>
                          {line.unitCost.currency === "USD" && line.costArs !== null && (
                            <div className="text-xs text-muted-foreground">
                              ≈ {formatMoney(line.costArs, "ARS")}
                            </div>
                          )}
                        </>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">{line.reason}</TableCell>
                  </TableRow>
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {result.missing.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Se usan pero no hay en stock</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Repuesto</TableHead>
                  <TableHead className="text-right">Trabajos</TableHead>
                  <TableHead>Motivo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.missing.map((m) => (
                  <TableRow key={m.description}>
                    <TableCell>{m.description}</TableCell>
                    <TableCell className="text-right">{m.jobs_count}</TableCell>
                    <TableCell className="text-sm">{m.reason}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {result.priceAlerts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Subieron de precio</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Artículo</TableHead>
                  <TableHead className="text-right">Compra anterior</TableHead>
                  <TableHead className="text-right">Última compra</TableHead>
                  <TableHead className="text-right">Suba</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.priceAlerts.map((a) => (
                  <TableRow key={a.articleId}>
                    <TableCell>
                      <Link href={`/stock/${a.articleId}`} className="hover:underline">
                        {a.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right">
                      {formatMoney(a.previous.amount, a.previous.currency)}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatMoney(a.last.amount, a.last.currency)}
                    </TableCell>
                    <TableCell className="text-right font-medium text-destructive">
                      +{a.changePct}%
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Página**

Reemplazar `src/app/(app)/recomendaciones/page.tsx` por:

```tsx
import { listRecommendations } from "@/lib/services/recommendations";
import { isStale } from "@/lib/recommendations/stale";
import { RecommendationGenerator } from "@/components/recommendations/recommendation-generator";
import { RecommendationView } from "@/components/recommendations/recommendation-view";

const dateTime = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Argentina/Buenos_Aires",
});

export default async function RecomendacionesPage() {
  const recommendations = await listRecommendations();
  const [latest, ...previous] = recommendations;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Recomendaciones de compra</h1>
          <p className="text-sm text-muted-foreground">
            {latest
              ? `Generada el ${dateTime.format(new Date(latest.generated_at))}`
              : "Todavía no hay recomendaciones."}
          </p>
        </div>
        <RecommendationGenerator autoStart={isStale(latest?.generated_at ?? null)} />
      </div>

      {latest && <RecommendationView result={latest.output} />}

      {previous.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-lg font-semibold">Anteriores</h2>
          {previous.map((rec) => (
            <details key={rec.id} className="rounded-md border p-3">
              <summary className="cursor-pointer text-sm font-medium">
                {dateTime.format(new Date(rec.generated_at))}
              </summary>
              <div className="mt-4">
                <RecommendationView result={rec.output} />
              </div>
            </details>
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Verificar todo**

Run: `npx vitest run && npx tsc --noEmit && npx eslint src`
Expected: tests pasan, sin errores. Si eslint marca `Date.now()`/`new Date()` como impuro en el render, mover el cálculo a una función fuera del componente.

- [ ] **Step 5: Commit**

```bash
git add src/components/recommendations "src/app/(app)/recomendaciones/page.tsx"
git commit -m "feat: pantalla de recomendaciones de compra"
```

---

### Task 6: Prueba en la app (con el usuario)

- [ ] **Step 1:** Abrir `/recomendaciones`: como no hay ninguna, se genera sola ("Generando recomendación…") y aparece con resumen, lista de compras, faltantes y alertas de precio.
- [ ] **Step 2:** Revisar con el usuario que las recomendaciones tengan sentido (artículos, cantidades, motivos) y que el corte de presupuesto coincida con los saldos de Efectivo pesos + Personal Pay.
- [ ] **Step 3:** Recargar la página: no se vuelve a generar (tiene menos de 7 días).
- [ ] **Step 4:** "Generar de nuevo": aparece la nueva y la anterior pasa a "Anteriores".
- [ ] **Step 5:** Ajustar el prompt según lo que diga el usuario; si todo está bien, ofrecer merge a `master`.
