-- Precio acordado en pesos o en dólares (ej. venta de un equipo en USD).
-- Si el precio es en USD, cada cobro en pesos guarda el dólar blue venta del día
-- del pago (usd_rate) para saber cuántos dólares de la deuda cubre.
-- Se puede correr más de una vez.

alter table public.jobs
  add column if not exists agreed_price_currency text not null default 'ARS'
  check (agreed_price_currency in ('ARS', 'USD'));

alter table public.transactions
  add column if not exists usd_rate numeric check (usd_rate > 0);

-- fn_create_job: lee agreed_price_currency de p_job y usd_rate de cada cobro.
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
    insert into public.job_costs (job_id, description, amount)
    values (v_job_id, v_cost ->> 'description', (v_cost ->> 'amount')::numeric);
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

-- fn_add_job_payment: nuevo parámetro p_usd_rate (blue venta, solo cobros en pesos).
drop function if exists public.fn_add_job_payment(uuid, uuid, numeric, numeric, date);
create or replace function public.fn_add_job_payment(
  p_job_id uuid,
  p_account_id uuid,
  p_amount numeric,
  p_exchange_rate numeric,
  p_date date,
  p_usd_rate numeric
)
returns void
language plpgsql
security invoker
as $$
declare
  v_currency text;
  v_description text;
  v_rate numeric;
  v_ars numeric;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'El monto tiene que ser mayor a 0';
  end if;

  select currency into v_currency from public.accounts where id = p_account_id;
  if not found then
    raise exception 'Cuenta de cobro inexistente';
  end if;

  v_rate := case when v_currency = 'USD' then p_exchange_rate else 1 end;
  if v_rate is null or v_rate <= 0 then
    raise exception 'Falta la cotización del dólar';
  end if;

  select description into v_description from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'Trabajo no encontrado';
  end if;

  insert into public.transactions (account_id, direction, amount, currency, exchange_rate, usd_rate, category, description, job_id, tx_date)
  values (p_account_id, 'in', p_amount, v_currency, v_rate,
          case when v_currency = 'ARS' then p_usd_rate end, 'trabajo',
          'Trabajo: ' || coalesce(v_description, ''), p_job_id, p_date);

  v_ars := round(p_amount * v_rate, 2);

  update public.jobs
  set total_charged = total_charged + v_ars,
      labor_price = case
        when labor_is_manual then labor_price
        else total_charged + v_ars - coalesce(historical_materials_cost, 0)
      end
  where id = p_job_id;
end;
$$;
