-- Precios de la competencia: nuevos y usados (para la lista de precios de usados).
alter table public.competitor_prices
  add column if not exists condition text not null default 'new'
  check (condition in ('new', 'used'));
