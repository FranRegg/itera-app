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
  /** Precio actual en la tienda de un proveedor (productos relacionados en /precios). */
  storePrice?: { amount: number; currency: Currency } | null;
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
  /** Ausente en recomendaciones guardadas antes del seguimiento de precios. */
  storePrice?: { amount: number; currency: Currency } | null;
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
