-- Costos externos de un trabajo en pesos o en dólares. El monto queda en su
-- moneda; la app lo pasa a pesos con el dólar venta del trabajo para los insumos.
-- Se puede correr más de una vez.

alter table public.job_costs
  add column if not exists currency text not null default 'ARS'
  check (currency in ('ARS', 'USD'));

-- fn_create_job: guarda la moneda de cada costo externo.
create or replace function public.fn_create_job(p_job jsonb, p_parts jsonb, p_costs jsonb, p_payments jsonb)
returns uuid
language plpgsql
security invoker
as $$
declare
  v_job_id uuid;
  v_part jsonb;
  v_cost jsonb;
  v_pay jsonb;
  v_currency text;
  v_date date := (p_job ->> 'job_date')::date;
  v_description text := p_job ->> 'description';
begin
  insert into public.jobs (
    job_date, description, client_name, city, notes,
    dolar_compra_rate, dolar_venta_rate,
    total_charged, labor_price, historical_materials_cost,
    currency, status, agreed_price, agreed_price_currency, labor_is_manual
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
    coalesce(p_job ->> 'status', 'in_progress'),
    (p_job ->> 'agreed_price')::numeric,
    coalesce(p_job ->> 'agreed_price_currency', 'ARS'),
    coalesce((p_job ->> 'labor_is_manual')::boolean, false)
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
    insert into public.job_costs (job_id, description, amount, currency)
    values (
      v_job_id,
      v_cost ->> 'description',
      (v_cost ->> 'amount')::numeric,
      coalesce(v_cost ->> 'currency', 'ARS')
    );
  end loop;

  for v_pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    select currency into v_currency from public.accounts where id = (v_pay ->> 'account_id')::uuid;
    if not found then
      raise exception 'Cuenta de cobro inexistente';
    end if;

    insert into public.transactions (account_id, direction, amount, currency, exchange_rate, usd_rate, category, description, job_id, tx_date)
    values (
      (v_pay ->> 'account_id')::uuid,
      'in',
      (v_pay ->> 'amount')::numeric,
      v_currency,
      case when v_currency = 'USD' then (v_pay ->> 'exchange_rate')::numeric else 1 end,
      case when v_currency = 'ARS' then (v_pay ->> 'usd_rate')::numeric end,
      'trabajo',
      'Trabajo: ' || v_description,
      v_job_id,
      v_date
    );
  end loop;

  return v_job_id;
end;
$$;

-- fn_update_job: guarda la moneda de cada costo externo.
create or replace function public.fn_update_job(p_job_id uuid, p_job jsonb, p_parts jsonb, p_costs jsonb)
returns void
language plpgsql
security invoker
as $$
declare
  v_part jsonb;
  v_cost jsonb;
  v_date date := (p_job ->> 'job_date')::date;
  v_description text := p_job ->> 'description';
  v_materials numeric := coalesce((p_job ->> 'historical_materials_cost')::numeric, 0);
  v_manual boolean := coalesce((p_job ->> 'labor_is_manual')::boolean, false);
begin
  perform 1 from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'Trabajo no encontrado';
  end if;

  update public.jobs
  set job_date = v_date,
      description = v_description,
      client_name = p_job ->> 'client_name',
      city = p_job ->> 'city',
      notes = p_job ->> 'notes',
      dolar_compra_rate = (p_job ->> 'dolar_compra_rate')::numeric,
      dolar_venta_rate = (p_job ->> 'dolar_venta_rate')::numeric,
      historical_materials_cost = v_materials,
      labor_is_manual = v_manual,
      labor_price = case
        when v_manual then (p_job ->> 'labor_price')::numeric
        else total_charged - v_materials
      end
  where id = p_job_id;

  delete from public.stock_movements where job_id = p_job_id and type = 'job_consumption';
  delete from public.job_parts where job_id = p_job_id;
  delete from public.job_costs where job_id = p_job_id;

  for v_part in select * from jsonb_array_elements(coalesce(p_parts, '[]'::jsonb)) loop
    insert into public.job_parts (job_id, article_id, quantity, unit_cost, unit_cost_currency, unit_cost_usd)
    values (
      p_job_id,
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
      p_job_id,
      'Trabajo: ' || v_description
    );
  end loop;

  for v_cost in select * from jsonb_array_elements(coalesce(p_costs, '[]'::jsonb)) loop
    insert into public.job_costs (job_id, description, amount, currency)
    values (
      p_job_id,
      v_cost ->> 'description',
      (v_cost ->> 'amount')::numeric,
      coalesce(v_cost ->> 'currency', 'ARS')
    );
  end loop;

  -- Los cobros conservan monto y fecha; solo se actualiza su descripción.
  update public.transactions
  set description = 'Trabajo: ' || v_description
  where job_id = p_job_id and category = 'trabajo';
end;
$$;
