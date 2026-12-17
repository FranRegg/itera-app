-- "Marcar todo como revisado" en Precios → Tecnología: fecha de la última revisión general.
-- Los días "sin revisar" de cada fila cuentan desde esta fecha o desde el último cambio en la web, la más reciente.
alter table public.pricing_settings add column if not exists tech_reviewed_at timestamptz;
