-- Nueva tienda de la competencia: Star Computación ('star').
alter table public.competitor_prices drop constraint if exists competitor_prices_store_check;
alter table public.competitor_prices add constraint competitor_prices_store_check
  check (store in ('rosario_norte', 'irosariocentro', 'hutec', 'star'));

alter table public.competitor_reads drop constraint if exists competitor_reads_store_check;
alter table public.competitor_reads add constraint competitor_reads_store_check
  check (store in ('rosario_norte', 'irosariocentro', 'hutec', 'star'));
