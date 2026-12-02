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
      storePrice: stat.storePrice ?? null,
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
