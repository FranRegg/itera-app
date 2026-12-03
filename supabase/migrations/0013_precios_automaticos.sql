-- Precios automáticos de accesorios: márgenes, dólar blue y ajustes.
alter table public.categories add column margin_pct numeric check (margin_pct >= 0);
alter table public.articles add column margin_pct numeric check (margin_pct >= 0);
alter table public.exchange_rates add column blue_buy numeric;
alter table public.exchange_rates add column blue_sell numeric;

create table public.pricing_settings (
  id boolean primary key default true check (id),
  blue_offset numeric not null default 20 check (blue_offset >= 0),
  rounding numeric not null default 1000 check (rounding > 0),
  last_run_at timestamptz,
  last_run_summary jsonb
);
insert into public.pricing_settings (id) values (true) on conflict do nothing;

alter table public.pricing_settings enable row level security;
create policy "authenticated_full_access" on public.pricing_settings
  for all to authenticated using (true) with check (true);
