-- Carga diaria de trabajos: costo de cada repuesto al momento de guardar,
-- costos externos (tercerizados / compras del día) y funciones atómicas
-- para crear y borrar un trabajo moviendo el stock.

alter table public.job_parts
  add column unit_cost numeric,
  add column unit_cost_currency text check (unit_cost_currency in ('ARS', 'USD'));

create table public.job_costs (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  description text not null,
  amount numeric not null, -- ARS
  created_at timestamptz not null default now()
);

create index job_costs_job_idx on public.job_costs (job_id);

alter table public.job_costs enable row level security;
create policy "authenticated_full_access" on public.job_costs
  for all to authenticated using (true) with check (true);

-- Crea el trabajo, sus repuestos (con su consumo de stock) y sus costos
-- externos. Todo o nada. Los montos vienen calculados desde la app.
create function public.fn_create_job(p_job jsonb, p_parts jsonb, p_costs jsonb)
returns uuid
language plpgsql
security invoker
as $$
declare
  v_job_id uuid;
  v_part jsonb;
  v_cost jsonb;
  v_date date := (p_job ->> 'job_date')::date;
  v_description text := p_job ->> 'description';
begin
  insert into public.jobs (
    job_date, description, client_name, city, notes,
    dolar_compra_rate, dolar_venta_rate,
    total_charged, labor_price, historical_materials_cost,
    currency, status
  ) values (
    v_date,
    v_description,
    p_job ->> 'client_name',
    p_job ->> 'city',
    p_job ->> 'notes',
    (p_job ->> 'dolar_compra_rate')::numeric,
    (p_job ->> 'dolar_venta_rate')::numeric,
    (p_job ->> 'total_charged')::numeric,
    (p_job ->> 'labor_price')::numeric,
    (p_job ->> 'historical_materials_cost')::numeric,
    'ARS',
    'delivered'
  )
  returning id into v_job_id;

  for v_part in select * from jsonb_array_elements(coalesce(p_parts, '[]'::jsonb)) loop
    insert into public.job_parts (job_id, article_id, quantity, unit_cost, unit_cost_currency, unit_cost_usd)
    values (
      v_job_id,
      (v_part ->> 'article_id')::uuid,
      (v_part ->> 'quantity')::numeric,
      (v_part ->> 'unit_cost')::numeric,
      v_part ->> 'unit_cost_currency',
      (v_part ->> 'unit_cost_usd')::numeric
    );

    insert into public.stock_movements (article_id, type, quantity_delta, movement_date, job_id, note)
    values (
      (v_part ->> 'article_id')::uuid,
      'job_consumption',
      -((v_part ->> 'quantity')::numeric),
      v_date,
      v_job_id,
      'Trabajo: ' || v_description
    );
  end loop;

  for v_cost in select * from jsonb_array_elements(coalesce(p_costs, '[]'::jsonb)) loop
    insert into public.job_costs (job_id, description, amount)
    values (v_job_id, v_cost ->> 'description', (v_cost ->> 'amount')::numeric);
  end loop;

  return v_job_id;
end;
$$;

-- Borra un trabajo devolviendo al stock sus repuestos (movimiento 'return',
-- así el historial del artículo cierra). job_parts y job_costs caen en
-- cascada; los consumos quedan con job_id = null por su FK.
create function public.fn_delete_job(p_job_id uuid)
returns void
language plpgsql
security invoker
as $$
declare
  v_description text;
begin
  select description into v_description from public.jobs where id = p_job_id;
  if not found then
    raise exception 'Trabajo no encontrado';
  end if;

  insert into public.stock_movements (article_id, type, quantity_delta, movement_date, note)
  select article_id, 'return', quantity, current_date,
         'Devolución por trabajo borrado: ' || coalesce(v_description, '')
  from public.job_parts
  where job_id = p_job_id;

  delete from public.jobs where id = p_job_id;
end;
$$;
