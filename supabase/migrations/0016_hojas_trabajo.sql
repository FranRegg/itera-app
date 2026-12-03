-- Hojas de recepción y garantía de trabajos.
alter table public.jobs
  add column job_number bigint,
  add column delivered_at date,
  add column part_type text check (part_type in ('original', 'alternative', 'na')),
  add column intake jsonb,
  add column unlock_code text;

-- Número correlativo: los existentes por fecha de creación.
with n as (select id, row_number() over (order by created_at, id) as rn from public.jobs)
update public.jobs j set job_number = n.rn from n where n.id = j.id;

create sequence public.jobs_job_number_seq owned by public.jobs.job_number;
select setval('public.jobs_job_number_seq', coalesce((select max(job_number) from public.jobs), 0) + 1, false);
alter table public.jobs alter column job_number set default nextval('public.jobs_job_number_seq');
alter table public.jobs alter column job_number set not null;
create unique index jobs_job_number_key on public.jobs (job_number);

-- Trabajos ya entregados: la entrega se aproxima con la última modificación.
update public.jobs
  set delivered_at = (updated_at at time zone 'America/Argentina/Buenos_Aires')::date
  where status = 'delivered' and delivered_at is null;
