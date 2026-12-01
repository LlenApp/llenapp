-- =====================================================================
-- Stage 1 server fixes:
--   1. A company cannot add or rename people who belong to another company.
--   2. Cancelled orders can really be deleted (through an audited RPC).
--   3. A tenant reset leaves empty settings plus the audit cutoff, in the
--      same transaction as the purge.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Staff
-- ---------------------------------------------------------------------

-- True when the person belongs to a company the caller does not manage.
-- Inactive memberships count too: that person is still someone else's staff.
create function private.belongs_to_unmanaged_tenant(p_user_id uuid, p_except_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.tenant_members m
    where m.user_id = p_user_id
      and m.tenant_id <> p_except_tenant
      and not private.has_role(m.tenant_id, array['owner', 'admin']::public.app_role[])
  );
$$;

revoke all on function private.belongs_to_unmanaged_tenant(uuid, uuid) from public, anon, authenticated;

create or replace function public.upsert_tenant_member(
  p_tenant_id uuid,
  p_user_id uuid,
  p_role public.app_role,
  p_can_dispatch boolean default false,
  p_is_active boolean default true
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_role public.app_role;
begin
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'No tienes permiso para gestionar el personal de esta empresa'
      using errcode = 'insufficient_privilege';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'No puedes cambiar tu propio rol' using errcode = 'insufficient_privilege';
  end if;

  select role into v_current_role
  from public.tenant_members
  where tenant_id = p_tenant_id and user_id = p_user_id;

  if (p_role = 'owner' or v_current_role = 'owner')
     and not private.has_role(p_tenant_id, array['owner']::public.app_role[]) then
    raise exception 'Solo el dueño puede gestionar a otros dueños'
      using errcode = 'insufficient_privilege';
  end if;

  if v_current_role is null and private.belongs_to_unmanaged_tenant(p_user_id, p_tenant_id) then
    raise exception 'No puedes agregar a esa persona' using errcode = 'insufficient_privilege';
  end if;

  insert into public.tenant_members (tenant_id, user_id, role, can_dispatch, is_active)
  values (p_tenant_id, p_user_id, p_role, p_can_dispatch, p_is_active)
  on conflict (tenant_id, user_id) do update
    set role = excluded.role,
        can_dispatch = excluded.can_dispatch,
        is_active = excluded.is_active;
end;
$$;

create or replace function public.update_staff_member(
  p_tenant_id uuid,
  p_user_id uuid,
  p_full_name text,
  p_role public.app_role,
  p_can_dispatch boolean,
  p_is_active boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_full_name, ''));
begin
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'Escribe el nombre completo' using errcode = 'check_violation';
  end if;
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'No tienes permiso' using errcode = 'insufficient_privilege';
  end if;

  -- This function edits people; adding them goes through upsert_tenant_member.
  if not exists (
    select 1 from public.tenant_members where tenant_id = p_tenant_id and user_id = p_user_id
  ) then
    raise exception 'Esa persona no pertenece a la empresa' using errcode = 'no_data_found';
  end if;

  if p_user_id = auth.uid() then
    update public.profiles set full_name = v_name where id = p_user_id;
    update public.tenant_members set can_dispatch = p_can_dispatch
    where tenant_id = p_tenant_id and user_id = p_user_id;
    return;
  end if;

  -- The name is shared by every company the person works for.
  if private.belongs_to_unmanaged_tenant(p_user_id, p_tenant_id)
     and (select full_name from public.profiles where id = p_user_id) is distinct from v_name then
    raise exception 'Esta persona también trabaja en otra empresa: solo ella puede cambiar su nombre'
      using errcode = 'insufficient_privilege';
  end if;

  perform public.upsert_tenant_member(p_tenant_id, p_user_id, p_role, p_can_dispatch, p_is_active);
  update public.profiles set full_name = v_name
  where id = p_user_id and full_name is distinct from v_name;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Delete a cancelled order
--
-- The old RLS policy could never work: no delete grant, a guard trigger and
-- a restrict foreign key from order_items. An order with any reported
-- payment is kept, because it is evidence of money.
-- ---------------------------------------------------------------------
drop policy if exists orders_delete_cancelled on public.orders;

create function public.delete_cancelled_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_items jsonb;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found
     or not private.has_role(v_order.tenant_id, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(v_order.tenant_id, 'delivery') then
    raise exception 'Solo el dueño o un administrador puede eliminar pedidos' using errcode = 'insufficient_privilege';
  end if;
  if v_order.status <> 'cancelled' or v_order.sale_id is not null then
    raise exception 'Solo se pueden eliminar pedidos cancelados que no tengan una venta cobrada'
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.order_payment_reports where order_id = p_order_id) then
    raise exception 'Este pedido tiene pagos reportados y se conserva como respaldo'
      using errcode = 'check_violation';
  end if;

  select coalesce(jsonb_agg(to_jsonb(i) order by i.id), '[]'::jsonb) into v_items
  from public.order_items i where i.order_id = p_order_id;

  perform set_config('app.tenant_purge', 'on', true);
  delete from public.order_items where order_id = p_order_id;
  delete from public.orders where id = p_order_id;
  perform set_config('app.tenant_purge', 'off', true);

  insert into public.audit_log (tenant_id, table_name, record_id, action, old_data, new_data, actor_id)
  values (v_order.tenant_id, 'orders', p_order_id::text, 'DELETE',
          to_jsonb(v_order) || jsonb_build_object('items', v_items), null, auth.uid());
end;
$$;

revoke all on function public.delete_cancelled_order(uuid) from public, anon, authenticated;
grant execute on function public.delete_cancelled_order(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Tenant reset: clean settings + audit cutoff
-- ---------------------------------------------------------------------
create or replace function public.control_reset_tenant(p_tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_counts jsonb := private.purge_tenant(p_tenant_id, false);
begin
  -- clock_timestamp(): later than the audit row written by the purge, so the
  -- company opens with an empty history. The flag keeps this update out of it.
  perform set_config('app.tenant_purge', 'on', true);
  update public.tenants
  set settings = jsonb_build_object('audit_reset_at', clock_timestamp())
  where id = p_tenant_id;
  perform set_config('app.tenant_purge', 'off', true);
  return v_counts;
end;
$$;
