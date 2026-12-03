-- Permite borrar archivos del bucket de facturas (para "Borrar borrador").
create policy "authenticated_delete_invoices"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'invoices');
