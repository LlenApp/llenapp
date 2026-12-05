-- Every application table exposed in the public schema must enforce RLS.
-- Private operational tables are intentionally stored in the private schema
-- and are not part of this public API coverage assertion.
begin;

create extension if not exists pgtap with schema extensions;

select plan(2);

select ok(
  not exists (
    select 1
    from (values
      ('tenants'), ('modules'), ('tenant_modules'), ('profiles'),
      ('platform_admins'), ('tenant_members'), ('audit_log'),
      ('exchange_rates'), ('products'), ('tanks'), ('product_recipes'),
      ('sales'), ('sale_items'), ('sale_payments'), ('production_batches'),
      ('water_movements'), ('stock_movements'), ('cash_registers'),
      ('cash_shifts'), ('cash_movements'), ('delivery_zones'),
      ('delivery_slots'), ('customers'), ('orders'), ('order_items'),
      ('message_templates'), ('quality_checks'), ('maintenance_tasks'),
      ('maintenance_logs'), ('order_payment_reports'), ('quality_check_voids')
    ) as expected(table_name)
    left join pg_class c
      on c.relname = expected.table_name
    left join pg_namespace n
      on n.oid = c.relnamespace and n.nspname = 'public'
    where c.oid is null or n.oid is null or c.relkind <> 'r' or not c.relrowsecurity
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
