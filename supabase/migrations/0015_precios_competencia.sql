-- Precios de tecnología de la competencia (iPhone, iPad, MacBook nuevos).
create table public.competitor_prices (
  id uuid primary key default gen_random_uuid(),
  store text not null check (store in ('rosario_norte', 'irosariocentro', 'hutec')),
  key text not null,              -- familia|modelo|almacenamiento normalizados
  screen text,                    -- pantalla ("11", "13") si la tienda la informa
  ram_gb integer,                 -- RAM si la tienda la informa
  name text not null,             -- nombre original en la tienda
  price_usd numeric not null check (price_usd > 0),
  read_at timestamptz not null
);
create index competitor_prices_key_idx on public.competitor_prices (key);

-- Estado de la última lectura de cada tienda.
create table public.competitor_reads (
  store text primary key check (store in ('rosario_norte', 'irosariocentro', 'hutec')),
  last_ok_at timestamptz,
  last_error text,
  last_error_at timestamptz
);

alter table public.competitor_prices enable row level security;
alter table public.competitor_reads enable row level security;
create policy "authenticated_full_access" on public.competitor_prices
  for all to authenticated using (true) with check (true);
create policy "authenticated_full_access" on public.competitor_reads
  for all to authenticated using (true) with check (true);
