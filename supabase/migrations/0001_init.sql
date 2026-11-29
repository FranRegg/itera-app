-- ITera — esquema inicial completo (Fases 1-4)
-- Convención: *_usd son columnas calculadas (currency_amount / exchange_rate si currency='ARS',
-- o = amount si currency='USD'). stock_actual y balance se mantienen por trigger a partir de
-- stock_movements / transactions — nunca se editan a mano.

create extension if not exists "pgcrypto";

-- =========================================================================
-- PROFILES (espejo de auth.users, 1 fila por dueño)
-- =========================================================================
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  created_at timestamptz not null default now()
);

-- =========================================================================
-- CATÁLOGO Y STOCK (Fase 1)
-- =========================================================================
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  notes text,
  created_at timestamptz not null default now()
);

create table public.articles (
  id uuid primary key default gen_random_uuid(),
  sku text unique,
  name text not null,
  category_id uuid references public.categories (id) on delete set null,
  unit text not null default 'unidad',
  stock_actual numeric not null default 0,
  stock_minimo numeric not null default 0,
  last_cost_amount numeric,
  last_cost_currency text check (last_cost_currency in ('ARS', 'USD')),
  last_cost_usd numeric,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index articles_category_idx on public.articles (category_id);
create index articles_low_stock_idx on public.articles (stock_actual, stock_minimo) where is_active;

-- =========================================================================
-- FACTURAS / OCR (Fase 2) — se crean ya en Fase 1 para no migrar en caliente
-- =========================================================================
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid references public.suppliers (id) on delete set null,
  invoice_date date not null default current_date,
  total_amount numeric,
  currency text not null default 'ARS' check (currency in ('ARS', 'USD')),
  exchange_rate numeric not null default 1,
  storage_path text,
  ocr_raw jsonb,
  status text not null default 'draft' check (status in ('draft', 'confirmed')),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  article_id uuid references public.articles (id) on delete set null,
  raw_description text not null,
  quantity numeric not null,
  unit_price numeric not null,
  match_status text not null default 'new' check (match_status in ('new', 'linked', 'ignored')),
  created_at timestamptz not null default now()
);

create index invoice_items_invoice_idx on public.invoice_items (invoice_id);

-- =========================================================================
-- MOVIMIENTOS DE STOCK (libro de solo-append) — Fase 1
-- =========================================================================
create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.articles (id) on delete restrict,
  type text not null check (type in ('purchase', 'sale', 'job_consumption', 'adjustment', 'return')),
  quantity_delta numeric not null, -- positivo = suma stock, negativo = resta
  unit_price numeric,
  currency text check (currency in ('ARS', 'USD')),
  exchange_rate numeric,
  unit_price_usd numeric,
  movement_date date not null default current_date,
  invoice_id uuid references public.invoices (id) on delete set null,
  job_id uuid, -- FK agregada luego de crear jobs (Fase 3), ver abajo
  note text,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create index stock_movements_article_idx on public.stock_movements (article_id, movement_date desc);
create index stock_movements_type_idx on public.stock_movements (type);

-- =========================================================================
-- TRABAJOS / REPARACIONES (Fase 3) — se crea ya en Fase 1
-- =========================================================================
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  job_date date not null default current_date,
  client_name text,
  client_phone text,
  device_type text, -- iphone / pc / otro
  device_model text,
  imei text,
  description text,
  deposit_amount numeric not null default 0,
  deposit_currency text check (deposit_currency in ('ARS', 'USD')),
  labor_price numeric not null default 0,
  total_charged numeric not null default 0,
  currency text not null default 'ARS' check (currency in ('ARS', 'USD')),
  exchange_rate numeric not null default 1,
  account_id uuid, -- FK agregada luego de crear accounts (Fase 4), ver abajo
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'done', 'delivered', 'cancelled')),
  warranty_until date,
  import_hash text unique,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index jobs_date_idx on public.jobs (job_date desc);
create index jobs_import_hash_idx on public.jobs (import_hash);

create table public.job_parts (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  article_id uuid not null references public.articles (id) on delete restrict,
  quantity numeric not null default 1,
  unit_cost_usd numeric,
  created_at timestamptz not null default now()
);

create index job_parts_job_idx on public.job_parts (job_id);

-- completar FK pendiente en stock_movements
alter table public.stock_movements
  add constraint stock_movements_job_fk foreign key (job_id) references public.jobs (id) on delete set null;

-- =========================================================================
-- FINANZAS / LIQUIDEZ (Fase 4) — se crea ya en Fase 1
-- =========================================================================
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null check (kind in ('efectivo', 'billetera', 'banco', 'usd_billete')),
  currency text not null check (currency in ('ARS', 'USD')),
  balance numeric not null default 0,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete restrict,
  direction text not null check (direction in ('in', 'out')),
  amount numeric not null check (amount > 0),
  currency text not null check (currency in ('ARS', 'USD')),
  exchange_rate numeric not null default 1,
  category text,
  description text,
  job_id uuid references public.jobs (id) on delete set null,
  invoice_id uuid references public.invoices (id) on delete set null,
  transfer_group_id uuid,
  tx_date date not null default current_date,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);

create index transactions_account_idx on public.transactions (account_id, tx_date desc);
create index transactions_transfer_group_idx on public.transactions (transfer_group_id);

-- completar FK pendiente en jobs
alter table public.jobs
  add constraint jobs_account_fk foreign key (account_id) references public.accounts (id) on delete set null;

-- =========================================================================
-- COTIZACIÓN USD (Fase 1)
-- =========================================================================
create table public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  date date not null unique,
  source text not null default 'dolarapi.com',
  usd_ars_buy numeric not null,
  usd_ars_sell numeric not null,
  is_manual boolean not null default false,
  created_at timestamptz not null default now()
);

-- =========================================================================
-- RECOMENDACIONES DE IA (Fase 4)
-- =========================================================================
create table public.ai_recommendations (
  id uuid primary key default gen_random_uuid(),
  generated_at timestamptz not null default now(),
  input_snapshot jsonb not null,
  output jsonb not null,
  model text not null,
  created_by uuid references public.profiles (id)
);

-- =========================================================================
-- TRIGGERS: mantener stock_actual y balance a partir de los libros de movimientos
-- =========================================================================
create function public.fn_apply_stock_movement() returns trigger as $$
begin
  if tg_op = 'INSERT' then
    update public.articles set stock_actual = stock_actual + new.quantity_delta, updated_at = now()
      where id = new.article_id;
  elsif tg_op = 'DELETE' then
    update public.articles set stock_actual = stock_actual - old.quantity_delta, updated_at = now()
      where id = old.article_id;
  elsif tg_op = 'UPDATE' then
    update public.articles set stock_actual = stock_actual - old.quantity_delta + new.quantity_delta, updated_at = now()
      where id = new.article_id;
  end if;
  return null;
end;
$$ language plpgsql security definer;

create trigger trg_stock_movements_apply
  after insert or update or delete on public.stock_movements
  for each row execute function public.fn_apply_stock_movement();

create function public.fn_apply_transaction() returns trigger as $$
begin
  if tg_op = 'INSERT' then
    update public.accounts set balance = balance + (case when new.direction = 'in' then new.amount else -new.amount end)
      where id = new.account_id;
  elsif tg_op = 'DELETE' then
    update public.accounts set balance = balance - (case when old.direction = 'in' then old.amount else -old.amount end)
      where id = old.account_id;
  elsif tg_op = 'UPDATE' then
    update public.accounts set balance = balance
      - (case when old.direction = 'in' then old.amount else -old.amount end)
      + (case when new.direction = 'in' then new.amount else -new.amount end)
      where id = new.account_id;
  end if;
  return null;
end;
$$ language plpgsql security definer;

create trigger trg_transactions_apply
  after insert or update or delete on public.transactions
  for each row execute function public.fn_apply_transaction();

-- recalcular last_cost_* del artículo cada vez que se registra una compra
create function public.fn_update_last_cost() returns trigger as $$
begin
  if new.type = 'purchase' then
    update public.articles
      set last_cost_amount = new.unit_price,
          last_cost_currency = new.currency,
          last_cost_usd = new.unit_price_usd,
          updated_at = now()
      where id = new.article_id;
  end if;
  return new;
end;
$$ language plpgsql security definer;

create trigger trg_stock_movements_last_cost
  after insert on public.stock_movements
  for each row execute function public.fn_update_last_cost();

-- =========================================================================
-- FUNCIÓN ATÓMICA: confirmar factura (Fase 2, definida ya para no migrar luego)
-- =========================================================================
create function public.fn_confirm_invoice(p_invoice_id uuid) returns void as $$
declare
  v_item record;
begin
  for v_item in select * from public.invoice_items where invoice_id = p_invoice_id and match_status = 'linked' loop
    insert into public.stock_movements (article_id, type, quantity_delta, unit_price, currency, exchange_rate, unit_price_usd, invoice_id, movement_date, note)
    select
      v_item.article_id,
      'purchase',
      v_item.quantity,
      v_item.unit_price,
      inv.currency,
      inv.exchange_rate,
      case when inv.currency = 'USD' then v_item.unit_price else v_item.unit_price / inv.exchange_rate end,
      p_invoice_id,
      inv.invoice_date,
      'Factura confirmada'
    from public.invoices inv where inv.id = p_invoice_id;
  end loop;

  update public.invoices set status = 'confirmed' where id = p_invoice_id;
end;
$$ language plpgsql security definer;

-- =========================================================================
-- VISTAS ANALÍTICAS
-- =========================================================================
create view public.v_purchase_price_history as
select sm.article_id, a.name as article_name, sm.movement_date, sm.unit_price, sm.currency,
       sm.exchange_rate, sm.unit_price_usd, sm.quantity_delta as quantity
from public.stock_movements sm
join public.articles a on a.id = sm.article_id
where sm.type = 'purchase'
order by sm.movement_date desc;

create view public.v_article_rotation as
select article_id,
  sum(case when movement_date >= current_date - 30 then -quantity_delta else 0 end) as consumed_30d,
  sum(case when movement_date >= current_date - 90 then -quantity_delta else 0 end) as consumed_90d,
  sum(case when movement_date >= current_date - 180 then -quantity_delta else 0 end) as consumed_180d
from public.stock_movements
where type in ('sale', 'job_consumption') and quantity_delta < 0
group by article_id;

create view public.v_low_stock as
select id as article_id, name, sku, stock_actual, stock_minimo, category_id
from public.articles
where is_active and stock_actual <= stock_minimo;

create view public.v_liquidity as
select currency, kind, sum(balance) as total_balance
from public.accounts
group by currency, kind;

create view public.v_job_margins as
select j.id as job_id, j.job_date, j.total_charged, j.currency,
  coalesce(sum(jp.quantity * jp.unit_cost_usd), 0) as parts_cost_usd,
  j.labor_price
from public.jobs j
left join public.job_parts jp on jp.job_id = j.id
group by j.id, j.job_date, j.total_charged, j.currency, j.labor_price;

-- =========================================================================
-- RLS: ambos dueños ven y editan todo (acceso idéntico); created_by solo auditoría
-- =========================================================================
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.suppliers enable row level security;
alter table public.articles enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.stock_movements enable row level security;
alter table public.jobs enable row level security;
alter table public.job_parts enable row level security;
alter table public.accounts enable row level security;
alter table public.transactions enable row level security;
alter table public.exchange_rates enable row level security;
alter table public.ai_recommendations enable row level security;

create policy "authenticated_full_access" on public.profiles for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.categories for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.suppliers for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.articles for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.invoices for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.invoice_items for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.stock_movements for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.jobs for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.job_parts for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.accounts for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.transactions for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.exchange_rates for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.ai_recommendations for all to authenticated using (true) with check (true);

-- =========================================================================
-- Trigger: crear profile automáticamente al registrar un usuario de Auth
-- =========================================================================
create function public.fn_handle_new_user() returns trigger as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.email));
  return new;
end;
$$ language plpgsql security definer set search_path = public;

create trigger trg_on_auth_user_created
  after insert on auth.users
  for each row execute function public.fn_handle_new_user();

-- =========================================================================
-- Seed de categorías base del rubro
-- =========================================================================
insert into public.categories (name, slug, sort_order) values
  ('Baterías autoprogramables iPhone', 'baterias-iphone', 1),
  ('Pantallas', 'pantallas', 2),
  ('Cables/Cargadores', 'cables-cargadores', 3),
  ('Fundas/Vidrios', 'fundas-vidrios', 4),
  ('Componentes PC', 'componentes-pc', 5),
  ('Equipos', 'equipos', 6);

insert into public.accounts (name, kind, currency, sort_order) values
  ('Efectivo ARS', 'efectivo', 'ARS', 1),
  ('Efectivo USD', 'usd_billete', 'USD', 2),
  ('Mercado Pago', 'billetera', 'ARS', 3),
  ('Personal Pay', 'billetera', 'ARS', 4);
