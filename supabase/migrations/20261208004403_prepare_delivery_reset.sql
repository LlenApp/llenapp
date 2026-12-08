-- Extend the existing tenant-scoped reset without executing a reset.
create or replace function private.purge_tenant(p_tenant_id uuid, p_drop boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_counts jsonb := '{}'::jsonb;
  v_n bigint;
begin
  perform 1 from public.tenants where id = p_tenant_id for update;
  if not found then
    raise exception 'La empresa no existe' using errcode = 'foreign_key_violation';
  end if;
  perform set_config('app.tenant_purge', 'on', true);

  delete from public.order_payment_reports where tenant_id = p_tenant_id;
  delete from public.order_items where tenant_id = p_tenant_id;
  delete from public.orders where tenant_id = p_tenant_id;
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('orders', v_n);
  delete from private.web_order_log where tenant_id = p_tenant_id;

  delete from public.stock_movements where tenant_id = p_tenant_id;
  delete from public.water_movements where tenant_id = p_tenant_id;
  delete from public.sale_payments where tenant_id = p_tenant_id;
  delete from public.sale_items where tenant_id = p_tenant_id;
  delete from public.sales where tenant_id = p_tenant_id;
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('sales', v_n);
  delete from public.production_batches where tenant_id = p_tenant_id;

  delete from public.cash_adjustments where tenant_id = p_tenant_id;
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('cash_adjustments', v_n);
  delete from public.cash_movements where tenant_id = p_tenant_id;
  delete from public.cash_shifts where tenant_id = p_tenant_id;
  delete from public.cash_registers where tenant_id = p_tenant_id;

  -- Delete tenant-specific profiles before their directory links. Keep shared Auth accounts.
  delete from private.portal_customer_profiles where tenant_id = p_tenant_id;
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('portal_customer_profiles', v_n);
  delete from public.customers where tenant_id = p_tenant_id;
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('customers', v_n);

  delete from public.quality_checks where tenant_id = p_tenant_id;
  delete from public.maintenance_logs where tenant_id = p_tenant_id;
  delete from public.maintenance_tasks where tenant_id = p_tenant_id;

  delete from public.product_recipes where tenant_id = p_tenant_id;
  delete from public.products where tenant_id = p_tenant_id;
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('products', v_n);
  delete from public.tanks where tenant_id = p_tenant_id;
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('tanks', v_n);

  delete from public.delivery_zones where tenant_id = p_tenant_id;
  delete from public.delivery_slots where tenant_id = p_tenant_id;
  delete from public.message_templates where tenant_id = p_tenant_id;
  delete from public.exchange_rates where tenant_id = p_tenant_id;

  delete from private.pos_sessions where tenant_id = p_tenant_id;
  delete from private.pin_attempts where tenant_id = p_tenant_id;
  delete from private.tenant_counters where tenant_id = p_tenant_id;

  if p_drop then
    delete from public.tenant_members where tenant_id = p_tenant_id;
    delete from public.tenant_modules where tenant_id = p_tenant_id;
    delete from private.tenant_secrets where tenant_id = p_tenant_id;
    delete from public.tenants where id = p_tenant_id;
  else
    update public.tenants set settings = '{}'::jsonb where id = p_tenant_id;
    insert into public.cash_registers (tenant_id, name) values (p_tenant_id, 'Caja principal');
    perform private.create_delivery_defaults(p_tenant_id);
    perform private.create_maintenance_defaults(p_tenant_id);
  end if;

  delete from public.audit_log where tenant_id = p_tenant_id;
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('audit', v_n);

  perform set_config('app.tenant_purge', 'off', true);

  insert into public.audit_log (tenant_id, table_name, record_id, action, old_data, new_data, actor_id)
  values (p_tenant_id, 'tenants', p_tenant_id::text, 'DELETE',
          jsonb_build_object('purge', case when p_drop then 'tenant_deleted' else 'tenant_reset' end, 'removed', v_counts),
          null, auth.uid());
  return v_counts;
end;
$$;
