-- Fase 2 — bucket privado para fotos/PDF de facturas + proveedor en texto libre
-- (el vínculo a la tabla suppliers queda fuera de alcance de esta fase).

alter table public.invoices
  add column supplier_name text;

insert into storage.buckets (id, name, public)
values ('invoices', 'invoices', false)
on conflict (id) do nothing;

create policy "authenticated_upload_invoices"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'invoices');

create policy "authenticated_read_invoices"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'invoices');
