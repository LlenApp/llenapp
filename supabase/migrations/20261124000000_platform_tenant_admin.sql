-- =====================================================================
-- Platform tools for the provider (superadmin) to manage client companies:
--   * reset a company to "just onboarded" (wipes data AND configuration,
--     keeps the company, its modules and its people),
--   * delete a company completely (e.g. the demo),
--   * list / add / remove the people of a company.
--
-- Sales, orders, logs and the audit trail are append-only for everyone.
-- Only these platform functions may purge them, and only for a whole
-- company: they set a transaction-local flag that the guard triggers
-- accept when the statement runs as the function owner (postgres).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Guards: honor the purge flag (never for API roles).
-- ---------------------------------------------------------------------
create or replace function private.is_tenant_purge()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting('app.tenant_purge', true), '') = 'on'
     and current_user = 'postgres';
$$;

create or replace function private.audit_log_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and private.is_tenant_purge() then
    return old;
  end if;
  raise exception 'audit_log is append-only'
    using errcode = 'insufficient_privilege';
end;
$$;

create or replace function private.sales_no_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.is_tenant_purge() then
    return old;
  end if;
  raise exception 'Las ventas no se borran: se anulan' using errcode = 'insufficient_privilege';
end;
$$;

-- Same as the cash_control version, plus: the purge itself is recorded
-- once (in purge_tenant), not row by row.
create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) - 'pin_hash' end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) - 'pin_hash' end;
  v_row jsonb := coalesce(v_new, v_old);
  v_tenant uuid;
  v_record text;
begin
  if private.is_tenant_purge() then
    return null;
  end if;
  -- Skip no-op updates and level/stock changes (their own logs record them).
  if tg_op = 'UPDATE'
     and (v_old - array['updated_at', 'level_l', 'stock_qty']) = (v_new - array['updated_at', 'level_l', 'stock_qty']) then
    return null;
  end if;

  v_tenant := case
    when tg_table_name = 'tenants' then (v_row ->> 'id')::uuid
    else (v_row ->> 'tenant_id')::uuid
  end;

  v_record := coalesce(
    v_row ->> 'id',
    v_row ->> 'product_id',
    concat_ws(':', v_row ->> 'tenant_id', coalesce(v_row ->> 'user_id', v_row ->> 'module_code'))
  );

  insert into public.audit_log (tenant_id, table_name, record_id, action, old_data, new_data, actor_id)
  values (v_tenant, tg_table_name, v_record, tg_op, v_old, v_new, auth.uid());

  return null;
end;
$$;

-- ---------------------------------------------------------------------
-- Core purge. Not callable from the API (private schema, no grants).
-- p_drop = false: keep the company row, its modules and its people.
-- p_drop = true:  delete the company too.
-- Returns how many rows were removed per area.
-- ---------------------------------------------------------------------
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
  if not exists (select 1 from public.tenants where id = p_tenant_id) then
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

  delete from public.cash_movements where tenant_id = p_tenant_id;
  delete from public.cash_shifts where tenant_id = p_tenant_id;
  delete from public.cash_registers where tenant_id = p_tenant_id;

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
  delete from private.tenant_counters where tenant_id = p_tenant_id;  -- sale and order numbers start at 1 again

  if p_drop then
    delete from public.tenant_members where tenant_id = p_tenant_id;
    delete from public.tenant_modules where tenant_id = p_tenant_id;
    delete from private.tenant_secrets where tenant_id = p_tenant_id;
    delete from public.tenants where id = p_tenant_id;
  else
    update public.tenants set settings = '{}'::jsonb where id = p_tenant_id;
  end if;

  delete from public.audit_log where tenant_id = p_tenant_id;
  get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('audit', v_n);

  perform set_config('app.tenant_purge', 'off', true);

  -- One audit row says who reset or deleted the company and when.
  insert into public.audit_log (tenant_id, table_name, record_id, action, old_data, new_data, actor_id)
  values (p_tenant_id, 'tenants', p_tenant_id::text, 'DELETE',
          jsonb_build_object('purge', case when p_drop then 'tenant_deleted' else 'tenant_reset' end, 'removed', v_counts),
          null, auth.uid());
  return v_counts;
end;
$$;

-- ---------------------------------------------------------------------
-- Platform API (superadmin only). The slug must be typed to confirm.
-- ---------------------------------------------------------------------
create function public.platform_reset_tenant(p_tenant_id uuid, p_confirm_slug text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Solo el administrador de la plataforma' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.tenants where id = p_tenant_id and slug = lower(btrim(p_confirm_slug))) then
    raise exception 'Escribe la dirección web de la empresa para confirmar' using errcode = 'check_violation';
  end if;
  return private.purge_tenant(p_tenant_id, false);
end;
$$;

create function public.platform_delete_tenant(p_tenant_id uuid, p_confirm_slug text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Solo el administrador de la plataforma' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.tenants where id = p_tenant_id and slug = lower(btrim(p_confirm_slug))) then
    raise exception 'Escribe la dirección web de la empresa para confirmar' using errcode = 'check_violation';
  end if;
  return private.purge_tenant(p_tenant_id, true);
end;
$$;

-- People of a company, with their login email (only the platform sees emails).
create function public.platform_tenant_members(p_tenant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Solo el administrador de la plataforma' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'user_id', m.user_id, 'role', m.role, 'can_dispatch', m.can_dispatch, 'is_active', m.is_active,
             'full_name', coalesce(nullif(p.full_name, ''), u.raw_user_meta_data ->> 'full_name', ''),
             'email', u.email, 'is_me', m.user_id = auth.uid(),
             'last_sign_in_at', u.last_sign_in_at)
           order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end, u.email)
    from public.tenant_members m
    join auth.users u on u.id = m.user_id
    left join public.profiles p on p.id = m.user_id
    where m.tenant_id = p_tenant_id), '[]'::jsonb);
end;
$$;

-- Removes a person's access to one company (their login stays).
create function public.platform_remove_member(p_tenant_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Solo el administrador de la plataforma' using errcode = 'insufficient_privilege';
  end if;
  delete from public.tenant_members where tenant_id = p_tenant_id and user_id = p_user_id;
  if not found then
    raise exception 'Esa persona no está en la empresa' using errcode = 'no_data_found';
  end if;
end;
$$;

-- Makes an existing login the owner of a company (used by the add-owner
-- Edge Function after it creates the account).
create function public.platform_set_owner(p_tenant_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Solo el administrador de la plataforma' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.tenants where id = p_tenant_id) then
    raise exception 'La empresa no existe' using errcode = 'foreign_key_violation';
  end if;
  insert into public.tenant_members (tenant_id, user_id, role, can_dispatch)
  values (p_tenant_id, p_user_id, 'owner', true)
  on conflict (tenant_id, user_id) do update set role = 'owner', is_active = true;
end;
$$;

-- Guard triggers call it as whoever runs the statement: always false for API roles.
revoke all on function private.is_tenant_purge() from public, anon;
grant execute on function private.is_tenant_purge() to authenticated, service_role;
revoke all on function private.purge_tenant(uuid, boolean) from public, anon, authenticated;
revoke all on function
  public.platform_reset_tenant(uuid, text),
  public.platform_delete_tenant(uuid, text),
  public.platform_tenant_members(uuid),
  public.platform_remove_member(uuid, uuid),
  public.platform_set_owner(uuid, uuid)
from public, anon;
grant execute on function
  public.platform_reset_tenant(uuid, text),
  public.platform_delete_tenant(uuid, text),
  public.platform_tenant_members(uuid),
  public.platform_remove_member(uuid, uuid),
  public.platform_set_owner(uuid, uuid)
to authenticated;
