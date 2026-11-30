-- Fase 3 — campos para el histórico importado desde Excel.

alter table public.jobs
  add column city text,
  add column notes text,
  add column dolar_compra_rate numeric,
  add column dolar_venta_rate numeric,
  add column historical_materials_cost numeric;
