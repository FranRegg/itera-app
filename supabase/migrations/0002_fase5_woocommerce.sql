-- Fase 5 — columnas para venta online (sync con WooCommerce) + bucket de fotos.

alter table public.articles
  add column sell_online boolean not null default false,
  add column sale_price numeric,
  add column sale_price_currency text check (sale_price_currency in ('ARS', 'USD')),
  add column description text,
  add column image_path text,
  add column wc_category_id integer,
  add column woocommerce_product_id integer,
  add column wc_sync_status text not null default 'pending'
    check (wc_sync_status in ('pending', 'synced', 'error')),
  add column wc_sync_error text,
  add column wc_last_synced_at timestamptz;

-- Bucket público: WooCommerce necesita descargar la foto por URL pública
-- para copiarla a su media library (a diferencia de `invoices`, privado).
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

create policy "authenticated_upload_product_images"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'product-images');

create policy "authenticated_update_product_images"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'product-images');

create policy "public_read_product_images"
  on storage.objects for select
  to public
  using (bucket_id = 'product-images');
