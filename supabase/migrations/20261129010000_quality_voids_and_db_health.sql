-- =====================================================================
-- 1. Sanitary quality check voids (preserves append-only immutability on
--    quality_checks while letting owners/admins hide mistaken readings).
-- 2. Database health & table telemetry RPC for the LlenApp Control portal.
-- =====================================================================

create table if not exists public.quality_check_voids (
  check_id   bigint primary key references public.quality_checks (id) on delete cascade,
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  voided_by  uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

create index if not exists quality_check_voids_tenant_idx on public.quality_check_voids (tenant_id);

alter table public.quality_check_voids enable row level security;

grant select, insert (check_id, tenant_id) on public.quality_check_voids to authenticated;

create policy quality_check_voids_select on public.quality_check_voids
  for select to authenticated
  using (tenant_id in (select private.my_tenant_ids()));

create policy quality_check_voids_insert on public.quality_check_voids
  for insert to authenticated
  with check (
    (select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
    and (select private.module_enabled(tenant_id, 'quality'))
    and exists (
      select 1 from public.quality_checks qc
      where qc.id = check_id and qc.tenant_id = quality_check_voids.tenant_id
    )
  );

create or replace function public.control_db_health()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'postgres_version', current_setting('server_version'),
    'checked_at', now(),
    'db_size_bytes', pg_database_size(current_database()),
    'db_size_pretty', pg_size_pretty(pg_database_size(current_database())),
    'counts', jsonb_build_object(
      'tenants', (select count(*) from public.tenants),
      'members', (select count(*) from public.tenant_members),
      'products', (select count(*) from public.products),
      'tanks', (select count(*) from public.tanks),
      'customers', (select count(*) from public.customers),
      'sales', (select count(*) from public.sales),
      'orders', (select count(*) from public.orders),
      'cash_shifts', (select count(*) from public.cash_shifts),
      'water_movements', (select count(*) from public.water_movements),
      'quality_checks', (select count(*) from public.quality_checks),
      'audit_log', (select count(*) from public.audit_log)
    ),
    'migrations', coalesce((
      select jsonb_agg(jsonb_build_object('version', version, 'name', name) order by version desc)
      from supabase_migrations.schema_migrations
    ), '[]'::jsonb),
    'latest_bcv', (
      select jsonb_build_object('rate_date', rate_date, 'rate_ves', rate_ves)
      from public.exchange_rates
      where source = 'bcv'
      order by rate_date desc
      limit 1
    )
  );
$$;

revoke all on function public.control_db_health() from public, anon, authenticated;
grant execute on function public.control_db_health() to service_role;
