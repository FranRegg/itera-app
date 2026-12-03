-- Moneda en que la web muestra cada producto: el tema muestra en pesos los que tienen la
-- etiqueta "pesos" y en USD el resto. La app guarda acá cuál es, para calcular el precio en esa moneda.
alter table public.articles add column web_currency text check (web_currency in ('ARS', 'USD'));
