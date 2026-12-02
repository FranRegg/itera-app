-- Seguimiento de precios de proveedores: links seguidos, productos y su historial.

create table public.price_sources (
  id uuid primary key default gen_random_uuid(),
  url text not null unique,
  kind text not null check (kind in ('product', 'list')),
  last_checked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

create table public.tracked_products (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.price_sources (id) on delete cascade,
  url text not null,
  name text not null,
  currency text not null check (currency in ('ARS', 'USD')),
  current_price numeric not null,
  previous_price numeric,
  price_changed_at timestamptz,
  article_id uuid references public.articles (id) on delete set null,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (source_id, url)
);

create index tracked_products_article_idx on public.tracked_products (article_id);

create table public.price_readings (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.tracked_products (id) on delete cascade,
  price numeric not null,
  currency text not null check (currency in ('ARS', 'USD')),
  read_at timestamptz not null default now()
);

create index price_readings_product_idx on public.price_readings (product_id, read_at desc);

alter table public.price_sources enable row level security;
alter table public.tracked_products enable row level security;
alter table public.price_readings enable row level security;

create policy "authenticated_full_access" on public.price_sources for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.tracked_products for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.price_readings for all to authenticated using (true) with check (true);
