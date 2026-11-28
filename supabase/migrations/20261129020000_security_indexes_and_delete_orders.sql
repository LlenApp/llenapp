-- Security & Performance Hardening (Fase 1):
-- 1. Covering indexes on high-traffic foreign keys (100+ plants scalability).
-- 2. Controlled RLS DELETE policy for cancelled orders without a sale (test/cancelled cleanup).

create index if not exists cash_movements_tenant_idx on public.cash_movements (tenant_id);
create index if not exists cash_movements_created_by_idx on public.cash_movements (created_by);
create index if not exists cash_shifts_opened_by_idx on public.cash_shifts (opened_by);
create index if not exists cash_shifts_closed_by_idx on public.cash_shifts (closed_by);
create index if not exists customers_zone_idx on public.customers (zone_id);
create index if not exists delivery_slots_tenant_idx on public.delivery_slots (tenant_id);
create index if not exists delivery_zones_tenant_idx on public.delivery_zones (tenant_id);
create index if not exists maintenance_logs_tenant_idx on public.maintenance_logs (tenant_id);
create index if not exists maintenance_tasks_tenant_idx on public.maintenance_tasks (tenant_id);
create index if not exists order_items_tenant_idx on public.order_items (tenant_id);
create index if not exists order_items_product_idx on public.order_items (product_id);
create index if not exists order_payment_reports_reviewed_by_idx on public.order_payment_reports (reviewed_by);
create index if not exists orders_customer_idx on public.orders (customer_id);
create index if not exists orders_sale_idx on public.orders (sale_id);
create index if not exists orders_zone_idx on public.orders (zone_id);
create index if not exists orders_slot_idx on public.orders (slot_id);
create index if not exists production_batches_tenant_idx on public.production_batches (tenant_id);
create index if not exists production_batches_product_idx on public.production_batches (product_id);
create index if not exists quality_checks_tank_idx on public.quality_checks (tank_id);
create index if not exists sale_items_tenant_idx on public.sale_items (tenant_id);
create index if not exists sale_items_product_idx on public.sale_items (product_id);
create index if not exists sales_recorded_by_idx on public.sales (recorded_by);
create index if not exists stock_movements_tenant_idx on public.stock_movements (tenant_id);
create index if not exists water_movements_tenant_idx on public.water_movements (tenant_id);
create index if not exists tenant_modules_module_code_idx on public.tenant_modules (module_code);

-- Allow owners/admins to delete ONLY cancelled orders that have no linked sale.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'orders' and policyname = 'orders_delete_cancelled'
  ) then
    create policy orders_delete_cancelled on public.orders
      for delete to authenticated
      using (
        (select private.has_role(tenant_id, array['owner'::public.app_role, 'admin'::public.app_role]))
        and (select private.module_enabled(tenant_id, 'delivery'))
        and status = 'cancelled'
        and sale_id is null
      );
  end if;
end $$;
