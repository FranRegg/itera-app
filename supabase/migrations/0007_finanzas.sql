-- Finanzas: cuentas iniciales y cobros de trabajos como ingresos en una cuenta.

insert into public.accounts (name, kind, currency, sort_order)
select v.name, v.kind, v.currency, v.sort_order
from (values
  ('Efectivo pesos', 'efectivo', 'ARS', 1),
  ('Personal Pay', 'billetera', 'ARS', 2),
  ('Dólares billete', 'usd_billete', 'USD', 3)
) as v(name, kind, currency, sort_order)
where not exists (select 1 from public.accounts a where a.name = v.name);

-- fn_create_job suma p_payments: cada cobro es un ingreso en su cuenta.
-- La moneda sale de la cuenta (no del cliente); en ARS la cotización es 1.
drop function public.fn_create_job(jsonb, jsonb, jsonb);

create function public.fn_create_job(p_job jsonb, p_parts jsonb, p_costs jsonb, p_payments jsonb)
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

  for v_pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    select currency into v_currency from public.accounts where id = (v_pay ->> 'account_id')::uuid;
    if not found then
      raise exception 'Cuenta de cobro inexistente';
    end if;

    insert into public.transactions (account_id, direction, amount, currency, exchange_rate, category, description, job_id, tx_date)
    values (
      (v_pay ->> 'account_id')::uuid,
      'in',
      (v_pay ->> 'amount')::numeric,
      v_currency,
      case when v_currency = 'USD' then (v_pay ->> 'exchange_rate')::numeric else 1 end,
      'trabajo',
      'Trabajo: ' || v_description,
      v_job_id,
      v_date
    );
  end loop;

  return v_job_id;
end;
$$;

-- fn_delete_job además borra los cobros (la FK de transactions.job_id es
-- "on delete set null": si no se borran antes, quedarían sumando al saldo).
create or replace function public.fn_delete_job(p_job_id uuid)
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

  delete from public.transactions where job_id = p_job_id;
  delete from public.jobs where id = p_job_id;
end;
$$;
