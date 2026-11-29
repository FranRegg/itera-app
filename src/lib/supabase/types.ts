// Tipos de la base alineados con supabase/migrations/0001_init.sql.
// Cuando el esquema evolucione, regenerar con:
//   npx supabase gen types typescript --project-id <id> > src/lib/supabase/types.ts

export type Currency = "ARS" | "USD";

export type Category = {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
  created_at: string;
};

export type Supplier = {
  id: string;
  name: string;
  notes: string | null;
  created_at: string;
};

export type Article = {
  id: string;
  sku: string | null;
  name: string;
  category_id: string | null;
  unit: string;
  stock_actual: number;
  stock_minimo: number;
  last_cost_amount: number | null;
  last_cost_currency: Currency | null;
  last_cost_usd: number | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type StockMovementType = "purchase" | "sale" | "job_consumption" | "adjustment" | "return";

export type StockMovement = {
  id: string;
  article_id: string;
  type: StockMovementType;
  quantity_delta: number;
  unit_price: number | null;
  currency: Currency | null;
  exchange_rate: number | null;
  unit_price_usd: number | null;
  movement_date: string;
  invoice_id: string | null;
  job_id: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
};

export type ExchangeRate = {
  id: string;
  date: string;
  source: string;
  usd_ars_buy: number;
  usd_ars_sell: number;
  is_manual: boolean;
  created_at: string;
};

export type PurchasePriceHistoryRow = {
  article_id: string;
  article_name: string;
  movement_date: string;
  unit_price: number;
  currency: Currency;
  exchange_rate: number;
  unit_price_usd: number;
  quantity: number;
};

export type LowStockRow = {
  article_id: string;
  name: string;
  sku: string | null;
  stock_actual: number;
  stock_minimo: number;
  category_id: string | null;
};
