// Tipos de la base alineados con supabase/migrations/0001_init.sql.
// Cuando el esquema evolucione, regenerar con:
//   npx supabase gen types typescript --project-id <id> > src/lib/supabase/types.ts

export type Currency = "ARS" | "USD";

export type Category = {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
  margin_pct: number | null;
  created_at: string;
};

export type Supplier = {
  id: string;
  name: string;
  notes: string | null;
  created_at: string;
};

export type WcSyncStatus = "pending" | "synced" | "error";

export type WcCategory = {
  id: number;
  name: string;
};

export type Article = {
  id: string;
  sku: string | null;
  name: string;
  category_id: string | null;
  margin_pct: number | null;
  web_currency: Currency | null;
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
  sell_online: boolean;
  sale_price: number | null;
  sale_price_currency: Currency | null;
  description: string | null;
  image_path: string | null;
  wc_category_id: number | null;
  woocommerce_product_id: number | null;
  wc_sync_status: WcSyncStatus;
  wc_sync_error: string | null;
  wc_last_synced_at: string | null;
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
  import_hash: string | null;
  created_by: string | null;
  created_at: string;
};

export type ExchangeRate = {
  id: string;
  date: string;
  source: string;
  usd_ars_buy: number;
  usd_ars_sell: number;
  blue_buy: number | null;
  blue_sell: number | null;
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

export type InvoiceStatus = "draft" | "confirmed";
export type InvoiceItemMatchStatus = "new" | "linked" | "ignored";

export type Invoice = {
  id: string;
  supplier_id: string | null;
  supplier_name: string | null;
  invoice_date: string;
  total_amount: number | null;
  currency: Currency;
  exchange_rate: number;
  storage_path: string | null;
  ocr_raw: unknown | null;
  status: InvoiceStatus;
  created_by: string | null;
  created_at: string;
};

export type InvoiceItem = {
  id: string;
  invoice_id: string;
  article_id: string | null;
  raw_description: string;
  quantity: number;
  unit_price: number;
  match_status: InvoiceItemMatchStatus;
  created_at: string;
};

export type JobStatus = "in_progress" | "ready" | "delivered";

export type PartType = "original" | "alternative" | "na";

/** Control del estado del equipo al recibirlo (ver src/lib/jobs/intake.ts). */
export type JobIntake = {
  powersOn: boolean | null;
  screen: "ok" | "scratched" | "broken" | null;
  body: "ok" | "scratched" | "dented" | "broken" | null;
  cameras: "ok" | "scratched" | "broken" | null;
  failing: string[];
  accessories: string[];
  otherAccessories: string;
  conditionNotes: string;
  codeInformed: boolean;
};

export type Job = {
  id: string;
  job_date: string;
  client_name: string | null;
  client_phone: string | null;
  device_type: string | null;
  device_model: string | null;
  imei: string | null;
  description: string | null;
  deposit_amount: number;
  deposit_currency: Currency | null;
  labor_price: number;
  total_charged: number;
  currency: Currency;
  exchange_rate: number;
  account_id: string | null;
  status: JobStatus;
  warranty_until: string | null;
  job_number: number;
  delivered_at: string | null;
  part_type: PartType | null;
  intake: JobIntake | null;
  /** Código de desbloqueo: nunca se imprime; se borra al entregar. */
  unlock_code: string | null;
  import_hash: string | null;
  city: string | null;
  notes: string | null;
  dolar_compra_rate: number | null;
  dolar_venta_rate: number | null;
  historical_materials_cost: number | null;
  agreed_price: number | null;
  agreed_price_currency: Currency;
  labor_is_manual: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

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
  currency: Currency;
  created_at: string;
};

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
  /** Blue venta del día de un cobro en pesos de un trabajo con precio en USD. */
  usd_rate: number | null;
  category: string | null;
  description: string | null;
  job_id: string | null;
  invoice_id: string | null;
  transfer_group_id: string | null;
  tx_date: string;
  created_by: string | null;
  created_at: string;
};

export type PriceSourceKind = "product" | "list";

export type PriceSource = {
  id: string;
  url: string;
  kind: PriceSourceKind;
  last_checked_at: string | null;
  last_error: string | null;
  created_at: string;
};

export type TrackedProduct = {
  id: string;
  source_id: string;
  url: string;
  name: string;
  currency: Currency;
  current_price: number;
  previous_price: number | null;
  price_changed_at: string | null;
  article_id: string | null;
  last_seen_at: string;
  created_at: string;
};

export type PriceReading = {
  id: string;
  product_id: string;
  price: number;
  currency: Currency;
  read_at: string;
};

export type PricingRunSummary = {
  ok: boolean;
  error: string | null;
  blue_sell: number | null;
  dollar_used: number | null;
  recalculated: number;
  changed: number;
  published: number;
  publish_errors: number;
};

export type PricingSettings = {
  id: true;
  blue_offset: number;
  rounding: number;
  last_run_at: string | null;
  last_run_summary: PricingRunSummary | null;
  /** Última vez que se marcaron todos los precios de tecnología como revisados (migración 0020). */
  tech_reviewed_at: string | null;
};

export type CompetitorStore = "rosario_norte" | "irosariocentro" | "hutec" | "star";

export type CompetitorPriceRow = {
  id: string;
  store: CompetitorStore;
  key: string;
  screen: string | null;
  ram_gb: number | null;
  name: string;
  price_usd: number;
  read_at: string;
  condition: "new" | "used";
};

export type CompetitorReadRow = {
  store: CompetitorStore;
  last_ok_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
};
