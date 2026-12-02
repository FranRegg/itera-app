-- Cuentas finales: Efectivo pesos, Personal Pay y Dólares billete.
-- Renombra las cuentas creadas en 0001 y borra Mercado Pago (no se usa).
do $$
begin
  if exists (
    select 1 from public.transactions t
    join public.accounts a on a.id = t.account_id
    where a.name = 'Mercado Pago'
  ) then
    raise exception 'Mercado Pago tiene movimientos: no se borra';
  end if;

  delete from public.accounts where name = 'Mercado Pago';

  update public.accounts set name = 'Efectivo pesos', sort_order = 1 where name = 'Efectivo ARS';
  update public.accounts set sort_order = 2 where name = 'Personal Pay';
  update public.accounts set name = 'Dólares billete', sort_order = 3 where name = 'Efectivo USD';
end $$;
