-- Fase 3 — protección contra importar dos veces la solapa Stock del Excel.
-- Cada fila importada deja su huella en el movimiento de stock que la carga
-- (igual que jobs.import_hash para la solapa Trabajos).

alter table public.stock_movements
  add column import_hash text unique;
