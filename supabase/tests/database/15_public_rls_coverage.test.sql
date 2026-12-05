-- Every application table exposed in the public schema must enforce RLS.
-- Private operational tables are intentionally stored in the private schema
-- and are not part of this public API coverage assertion.
begin;

create extension if not exists pgtap with schema extensions;

select plan(2);

with expected(table_name) as (
  values
    ('tenants'), ('modules'), ('tenant_modules'), ('profiles'),
    ('platform_admins'), ('tenant_members'), ('audit_log'),
    ('exchange_rates'), ('products'), ('tanks'), ('product_recipes'),
    ('sales'), ('sale_items'), ('sale_payments'), ('production_batches'),
    ('water_movements'), ('stock_movements'), ('cash_registers'),
    ('cash_shifts'), ('cash_movements'), ('delivery_zones'),
    ('delivery_slots'), ('customers'), ('orders'), ('order_items'),
    ('message_templates'), ('quality_checks'), ('maintenance_tasks'),
    ('maintenance_logs'), ('order_payment_reports'), ('quality_check_voids')
),
public_tables as (
  select c.relname, c.relkind, c.relrowsecurity
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
)
select ok(
  not exists (
    select 1
    from expected e
    left join public_tables p on p.relname = e.table_name
    where p.relname is null or p.relkind <> 'r' or not p.relrowsecurity
  ),
  'Every expected public application table exists and has RLS enabled'
);

select ok(
  not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind = 'r'
      and c.relrowsecurity = false
      and c.relname in (
        'tenants', 'modules', 'tenant_modules', 'profiles',
        'platform_admins', 'tenant_members', 'audit_log',
        'exchange_rates', 'products', 'tanks', 'product_recipes',
        'sales', 'sale_items', 'sale_payments', 'production_batches',
        'water_movements', 'stock_movements', 'cash_registers',
        'cash_shifts', 'cash_movements', 'delivery_zones',
        'delivery_slots', 'customers', 'orders', 'order_items',
        'message_templates', 'quality_checks', 'maintenance_tasks',
        'maintenance_logs', 'order_payment_reports', 'quality_check_voids'
      )
  ),
  'No public application table silently loses row-level security'
);

select * from finish();
rollback;
