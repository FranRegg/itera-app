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
