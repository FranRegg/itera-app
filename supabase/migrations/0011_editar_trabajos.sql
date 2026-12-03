-- Edición de trabajos y borrado de cobros.

-- Reemplaza datos, repuestos, costos y consumos de stock de un trabajo.
-- No toca total cobrado, estado ni precio acordado. Los triggers de
-- stock_movements corrigen el stock con la diferencia.
create function public.fn_update_job(p_job_id uuid, p_job jsonb, p_parts jsonb, p_costs jsonb)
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
    insert into public.job_costs (job_id, description, amount)
    values (p_job_id, v_cost ->> 'description', (v_cost ->> 'amount')::numeric);
  end loop;

  -- Los cobros conservan monto y fecha; solo se actualiza su descripción.
  update public.transactions
  set description = 'Trabajo: ' || v_description
  where job_id = p_job_id and category = 'trabajo';
end;
$$;

-- Borra un cobro: el trigger devuelve el saldo a la cuenta; el trabajo
-- descuenta el monto en pesos y recalcula la mano de obra si no es manual.
create function public.fn_delete_job_payment(p_transaction_id uuid)
returns uuid
language plpgsql
security invoker
as $$
declare
  v_job_id uuid;
  v_ars numeric;
begin
  select job_id, round(amount * exchange_rate, 2) into v_job_id, v_ars
  from public.transactions
  where id = p_transaction_id and job_id is not null;
  if not found then
    raise exception 'Cobro no encontrado';
  end if;

  perform 1 from public.jobs where id = v_job_id for update;
  delete from public.transactions where id = p_transaction_id;

  update public.jobs
  set total_charged = total_charged - v_ars,
      labor_price = case
        when labor_is_manual then labor_price
        else total_charged - v_ars - coalesce(historical_materials_cost, 0)
      end
  where id = v_job_id;

  return v_job_id;
end;
$$;
