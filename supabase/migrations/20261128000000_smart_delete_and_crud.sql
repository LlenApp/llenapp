-- =====================================================================
-- Smart delete (hard-delete when unused, archive when referenced by
-- history), full staff/customer/register/task editing, WhatsApp template
-- restoration, reserved system slugs, and complete tenant reset defaults.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Reserved slugs (so /:slug never collides with app routes)
-- ---------------------------------------------------------------------
alter table public.tenants
  add constraint tenants_slug_not_reserved check (
    slug not in (
      'login', 'recuperar', 'panel', 'pos', 'reparto', 'calidad', 'v',
      'pedir', 'pedido', 'sin-acceso', 'plataforma', 'control', 'admin',
      'api', 'assets', 'precios', 'privacidad', 'terminos', 'soporte', 'demo'
    )
  );

-- ---------------------------------------------------------------------
-- 2. Re-seed defaults on tenant reset (boxes, zones, slots, templates,
--    maintenance) while keeping products and tanks empty.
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

-- ---------------------------------------------------------------------
-- 3. Products: smart delete (hard delete if unused, archive if used)
-- ---------------------------------------------------------------------
create function public.delete_or_archive_product(p_product_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid;
  v_used boolean;
begin
  select tenant_id into v_tenant from public.products where id = p_product_id for update;
  if v_tenant is null then
    raise exception 'El producto no existe' using errcode = 'no_data_found';
  end if;
  if not private.has_role(v_tenant, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(v_tenant, 'pos') then
    raise exception 'Solo el dueño o un administrador puede eliminar productos' using errcode = 'insufficient_privilege';
  end if;

  v_used := exists (select 1 from public.sale_items where product_id = p_product_id)
         or exists (select 1 from public.order_items where product_id = p_product_id)
         or exists (select 1 from public.production_batches where product_id = p_product_id)
         or exists (select 1 from public.stock_movements where product_id = p_product_id);

  if v_used then
    update public.products
    set is_active = false, web_enabled = false, shortcut = null
    where id = p_product_id;
    return 'archived';
  end if;

  delete from public.products where id = p_product_id;
  return 'deleted';
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Customers: archive flag, full update (including phone), bottle
--    adjustment, and smart delete
-- ---------------------------------------------------------------------
alter table public.customers
  add column if not exists is_active boolean not null default true;

create or replace function public.list_customers(p_tenant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(p_tenant_id, 'customers') then
    raise exception 'No tienes permiso para ver clientes' using errcode = 'insufficient_privilege';
  end if;

  return coalesce((
    select jsonb_agg(row_to_json(x)::jsonb order by x.last_activity desc nulls last, x.name)
    from (
      select c.id, c.name, c.phone, c.address, c.zone_id, c.notes, c.bottles_held, c.reminder_days,
             c.reminded_at, c.created_at, c.is_active,
             (select count(*) from public.orders o where o.customer_id = c.id and o.status <> 'cancelled') as orders_count,
             (select count(*) from public.orders o where o.customer_id = c.id and o.status in ('new', 'confirmed', 'dispatched')) as open_orders,
             (select coalesce(sum(s.total_usd), 0) from public.sales s
               where s.tenant_id = c.tenant_id and s.customer_phone = c.phone and s.status = 'completed') as total_usd,
             greatest(c.last_order_at,
                      (select max(o.created_at) from public.orders o where o.customer_id = c.id and o.status <> 'cancelled'),
                      (select max(s.created_at) from public.sales s
                        where s.tenant_id = c.tenant_id and s.customer_phone = c.phone and s.status = 'completed')) as last_activity
      from public.customers c
      where c.tenant_id = p_tenant_id
    ) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.get_due_reminders(p_tenant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_default_days integer;
begin
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(p_tenant_id, 'customers') then
    raise exception 'No tienes permiso para ver recordatorios' using errcode = 'insufficient_privilege';
  end if;

  select coalesce((settings #>> '{customers,reminder_days}')::int, 7)
  into v_default_days from public.tenants where id = p_tenant_id;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'phone', c.phone,
      'last_order_at', c.last_order_at,
      'days', coalesce(c.reminder_days, v_default_days),
      'bottles_held', c.bottles_held
    ) order by c.last_order_at)
    from public.customers c
    where c.tenant_id = p_tenant_id
      and c.is_active
      and c.last_order_at is not null
      and c.last_order_at <= now() - make_interval(days => coalesce(c.reminder_days, v_default_days))
      and (c.reminded_at is null or c.reminded_at <= now() - interval '3 days')
      and not exists (
        select 1 from public.orders o
        where o.customer_id = c.id and o.status in ('new', 'confirmed', 'dispatched')
      )
  ), '[]'::jsonb);
end;
$$;

create function public.update_customer(
  p_customer_id uuid,
  p_name text,
  p_phone text,
  p_address text default null,
  p_zone_id uuid default null,
  p_notes text default null,
  p_reminder_days integer default null,
  p_bottles_held integer default null,
  p_is_active boolean default true
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.customers;
  v_phone text := private.normalize_phone(p_phone);
begin
  select * into v_c from public.customers where id = p_customer_id for update;
  if not found then
    raise exception 'El cliente no existe' using errcode = 'no_data_found';
  end if;
  if not private.has_role(v_c.tenant_id, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(v_c.tenant_id, 'customers') then
    raise exception 'No tienes permiso para editar clientes' using errcode = 'insufficient_privilege';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 then
    raise exception 'Escribe el nombre del cliente' using errcode = 'check_violation';
  end if;
  if v_phone is null then
    raise exception 'Escribe un celular válido, por ejemplo 0412 123 4567' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.customers where tenant_id = v_c.tenant_id and phone = v_phone and id <> p_customer_id) then
    raise exception 'Ya existe otro cliente con ese celular' using errcode = 'unique_violation';
  end if;
  if p_reminder_days is not null and (p_reminder_days < 1 or p_reminder_days > 90) then
    raise exception 'Los días para recordar van de 1 a 90' using errcode = 'check_violation';
  end if;
  if p_bottles_held is not null and (p_bottles_held < 0 or p_bottles_held > 500) then
    raise exception 'La cantidad de botellones va de 0 a 500' using errcode = 'check_violation';
  end if;

  update public.customers set
    name = btrim(p_name),
    phone = v_phone,
    address = nullif(btrim(coalesce(p_address, '')), ''),
    zone_id = p_zone_id,
    notes = nullif(btrim(coalesce(p_notes, '')), ''),
    reminder_days = p_reminder_days,
    bottles_held = coalesce(p_bottles_held, bottles_held),
    is_active = coalesce(p_is_active, is_active)
  where id = p_customer_id;
end;
$$;

create function public.delete_or_archive_customer(p_customer_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.customers;
  v_used boolean;
begin
  select * into v_c from public.customers where id = p_customer_id for update;
  if not found then
    raise exception 'El cliente no existe' using errcode = 'no_data_found';
  end if;
  if not private.has_role(v_c.tenant_id, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(v_c.tenant_id, 'customers') then
    raise exception 'Solo el dueño o un administrador puede eliminar clientes' using errcode = 'insufficient_privilege';
  end if;

  v_used := exists (select 1 from public.orders where customer_id = p_customer_id)
         or exists (select 1 from public.sales where tenant_id = v_c.tenant_id and customer_phone = v_c.phone);

  if v_used then
    update public.customers set is_active = false where id = p_customer_id;
    return 'archived';
  end if;

  delete from public.customers where id = p_customer_id;
  return 'deleted';
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Tanks & Cash Registers: smart delete
-- ---------------------------------------------------------------------
create function public.delete_or_archive_tank(p_tank_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.tanks where id = p_tank_id for update;
  if v_tenant is null then
    raise exception 'El tanque no existe' using errcode = 'no_data_found';
  end if;
  if not private.has_role(v_tenant, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(v_tenant, 'water_inventory') then
    raise exception 'Solo el dueño o un administrador puede eliminar tanques' using errcode = 'insufficient_privilege';
  end if;

  if exists (select 1 from public.water_movements where tank_id = p_tank_id) then
    update public.tanks set is_active = false where id = p_tank_id;
    return 'archived';
  end if;

  delete from public.tanks where id = p_tank_id;
  return 'deleted';
end;
$$;

create function public.delete_or_archive_register(p_register_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.cash_registers where id = p_register_id for update;
  if v_tenant is null then
    raise exception 'La caja no existe' using errcode = 'no_data_found';
  end if;
  if not private.has_role(v_tenant, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(v_tenant, 'cash') then
    raise exception 'Solo el dueño o un administrador puede eliminar cajas' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.cash_shifts where register_id = p_register_id and status = 'open') then
    raise exception 'Cierra primero el turno abierto de esta caja antes de desactivarla o eliminarla'
      using errcode = 'check_violation';
  end if;

  if exists (select 1 from public.cash_shifts where register_id = p_register_id) then
    update public.cash_registers set is_active = false where id = p_register_id;
    return 'archived';
  end if;

  delete from public.cash_registers where id = p_register_id;
  return 'deleted';
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Delivery zones & slots: direct delete (orders/customers use SET NULL)
--    + restore default WhatsApp templates
-- ---------------------------------------------------------------------
grant delete on public.delivery_zones, public.delivery_slots to authenticated;

create policy delivery_zones_delete on public.delivery_zones
  for delete to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
         and (select private.module_enabled(tenant_id, 'delivery')));

create policy delivery_slots_delete on public.delivery_slots
  for delete to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
         and (select private.module_enabled(tenant_id, 'delivery')));

create function public.restore_default_templates(p_tenant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'Solo el dueño o un administrador puede restaurar los mensajes' using errcode = 'insufficient_privilege';
  end if;

  insert into public.message_templates (tenant_id, key, body) values
    (p_tenant_id, 'order_received', 'Hola {nombre}, recibimos tu pedido N° {numero} en {empresa}. Total aproximado: {total}. Te avisamos cuando salga. Sigue tu pedido aquí: {enlace}'),
    (p_tenant_id, 'order_confirmed', 'Hola {nombre}, tu pedido N° {numero} está confirmado para el turno de la {turno}. Total aproximado: {total}.'),
    (p_tenant_id, 'order_on_the_way', 'Hola {nombre}, tu pedido N° {numero} ya va en camino. Total: {total}.'),
    (p_tenant_id, 'repurchase_reminder', 'Hola {nombre}, te escribimos de {empresa}. ¿Ya te toca recargar el agua? Haz tu pedido aquí: {enlace}')
  on conflict (tenant_id, key) do update set body = excluded.body;
end;
$$;

grant insert (tenant_id, key, body) on public.message_templates to authenticated;
create policy message_templates_insert on public.message_templates
  for insert to authenticated
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])));

-- ---------------------------------------------------------------------
-- 7. Quality & Maintenance: smart delete for tasks + delete mistaken check
-- ---------------------------------------------------------------------
create function public.delete_or_archive_maintenance_task(p_task_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.maintenance_tasks where id = p_task_id for update;
  if v_tenant is null then
    raise exception 'La tarea no existe' using errcode = 'no_data_found';
  end if;
  if not private.has_role(v_tenant, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(v_tenant, 'quality') then
    raise exception 'Solo el dueño o un administrador puede eliminar tareas' using errcode = 'insufficient_privilege';
  end if;

  if exists (select 1 from public.maintenance_logs where task_id = p_task_id) then
    update public.maintenance_tasks set is_active = false where id = p_task_id;
    return 'archived';
  end if;

  delete from public.maintenance_tasks where id = p_task_id;
  return 'deleted';
end;
$$;

create trigger quality_checks_audit after delete on public.quality_checks
  for each row execute function private.audit_row();

create function public.delete_quality_check(p_check_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_check public.quality_checks;
begin
  select * into v_check from public.quality_checks where id = p_check_id for update;
  if not found then
    raise exception 'El control no existe' using errcode = 'no_data_found';
  end if;
  if not private.has_role(v_check.tenant_id, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(v_check.tenant_id, 'quality') then
    raise exception 'Solo el dueño o un administrador puede eliminar controles' using errcode = 'insufficient_privilege';
  end if;

  perform set_config('app.tenant_purge', 'on', true);
  delete from public.quality_checks where id = p_check_id;
  perform set_config('app.tenant_purge', 'off', true);

  insert into public.audit_log (tenant_id, table_name, record_id, action, old_data, new_data, actor_id)
  values (v_check.tenant_id, 'quality_checks', p_check_id::text, 'DELETE', to_jsonb(v_check), null, auth.uid());
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Staff management from /panel/personal: edit name/role/dispatch/active
--    and remove member from company
-- ---------------------------------------------------------------------
create function public.update_staff_member(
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

  if p_user_id = auth.uid() then
    if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[]) then
      raise exception 'No tienes permiso' using errcode = 'insufficient_privilege';
    end if;
    update public.profiles set full_name = v_name where id = p_user_id;
    update public.tenant_members set can_dispatch = p_can_dispatch
    where tenant_id = p_tenant_id and user_id = p_user_id;
    return;
  end if;

  perform public.upsert_tenant_member(p_tenant_id, p_user_id, p_role, p_can_dispatch, p_is_active);
  update public.profiles set full_name = v_name where id = p_user_id;
end;
$$;

create function public.remove_staff_member(p_tenant_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target_role public.app_role;
begin
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'Solo el dueño o un administrador puede quitar personal' using errcode = 'insufficient_privilege';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'No puedes quitarte tu propio acceso' using errcode = 'check_violation';
  end if;

  select role into v_target_role from public.tenant_members
  where tenant_id = p_tenant_id and user_id = p_user_id;

  if v_target_role is null then
    raise exception 'Esa persona no pertenece a la empresa' using errcode = 'no_data_found';
  end if;
  if v_target_role = 'owner' and not private.has_role(p_tenant_id, array['owner']::public.app_role[]) then
    raise exception 'Solo un dueño puede quitar a otro dueño' using errcode = 'insufficient_privilege';
  end if;

  delete from public.tenant_members where tenant_id = p_tenant_id and user_id = p_user_id;
  delete from private.pos_sessions where tenant_id = p_tenant_id and (seller_id = p_user_id or device_user_id = p_user_id);
end;
$$;

-- ---------------------------------------------------------------------
-- 9. Sync POS customer into CRM + allow orders when a company has not
--    configured delivery slots yet + Realtime publication
-- ---------------------------------------------------------------------
create function private.sync_sale_customer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := private.normalize_phone(new.customer_phone);
begin
  if v_phone is not null and private.module_enabled(new.tenant_id, 'customers') then
    insert into public.customers (tenant_id, phone, name, last_order_at)
    values (
      new.tenant_id,
      v_phone,
      coalesce(nullif(btrim(new.customer_name), ''), 'Cliente ' || right(v_phone, 4)),
      new.created_at
    )
    on conflict (tenant_id, phone) do update
      set last_order_at = greatest(coalesce(public.customers.last_order_at, excluded.last_order_at), excluded.last_order_at),
          is_active = true;
  end if;
  return new;
end;
$$;

create trigger sales_sync_customer
  after insert on public.sales
  for each row execute function private.sync_sale_customer();

create or replace function private.insert_order(
  p_tenant_id uuid,
  p_channel text,
  p_phone text,
  p_name text,
  p_address text,
  p_zone_id uuid,
  p_slot_id uuid,
  p_delivery_date date,
  p_items jsonb,
  p_payment_hint text,
  p_notes text,
  p_web_only boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := private.normalize_phone(p_phone);
  v_name text := btrim(coalesce(p_name, ''));
  v_address text := btrim(coalesce(p_address, ''));
  v_today date := private.tenant_today(p_tenant_id);
  v_has_slots boolean;
  v_customer uuid;
  v_order uuid;
  v_lines jsonb;
  v_total numeric;
begin
  if v_phone is null then
    raise exception 'Escribe un número de celular válido, por ejemplo 0412 123 4567' using errcode = 'check_violation';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'Escribe tu nombre' using errcode = 'check_violation';
  end if;
  if char_length(v_address) < 5 or char_length(v_address) > 300 then
    raise exception 'Escribe la dirección completa (mínimo 5 letras)' using errcode = 'check_violation';
  end if;
  if p_delivery_date is null or p_delivery_date < v_today or p_delivery_date > v_today + 7 then
    raise exception 'La fecha de entrega debe ser entre hoy y los próximos 7 días' using errcode = 'check_violation';
  end if;
  if p_zone_id is not null and not exists (
    select 1 from public.delivery_zones where id = p_zone_id and tenant_id = p_tenant_id and is_active) then
    raise exception 'Elige una zona válida' using errcode = 'check_violation';
  end if;

  select exists (select 1 from public.delivery_slots where tenant_id = p_tenant_id and is_active) into v_has_slots;
  if v_has_slots then
    if p_slot_id is null or not exists (
      select 1 from public.delivery_slots where id = p_slot_id and tenant_id = p_tenant_id and is_active) then
      raise exception 'Elige el turno de entrega' using errcode = 'check_violation';
    end if;
  elsif p_slot_id is not null and not exists (
    select 1 from public.delivery_slots where id = p_slot_id and tenant_id = p_tenant_id) then
    raise exception 'Turno no válido' using errcode = 'check_violation';
  end if;

  if p_payment_hint is not null and p_payment_hint not in ('card', 'mobile_payment', 'cash_ves', 'cash_usd', 'usdt') then
    raise exception 'Forma de pago no válida' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 20 then
    raise exception 'Elige al menos un producto' using errcode = 'check_violation';
  end if;

  begin
    select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_lines
    from (
      select q.product_id, q.qty, p.name, p.price_usd
      from (
        select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'qty')::numeric) as qty
        from jsonb_array_elements(p_items) e group by 1
      ) q
      left join public.products p
        on p.id = q.product_id and p.tenant_id = p_tenant_id and p.is_active
       and (p.web_enabled or not p_web_only)
    ) x;
  exception when invalid_text_representation then
    raise exception 'Hay un producto o cantidad inválida' using errcode = 'check_violation';
  end;

  if exists (select 1 from jsonb_to_recordset(v_lines) as l(name text, qty numeric)
             where l.name is null or l.qty is null or l.qty < 1 or l.qty > 50 or l.qty <> trunc(l.qty)) then
    raise exception 'Revisa los productos y cantidades (de 1 a 50)' using errcode = 'check_violation';
  end if;

  select coalesce(sum(round(l.price_usd * l.qty, 2)), 0) into v_total
  from jsonb_to_recordset(v_lines) as l(price_usd numeric, qty numeric);

  insert into public.customers (tenant_id, phone, name, address, zone_id, is_active)
  values (p_tenant_id, v_phone, v_name, v_address, p_zone_id, true)
  on conflict (tenant_id, phone) do update set is_active = true;
  select id into v_customer from public.customers where tenant_id = p_tenant_id and phone = v_phone;

  insert into public.orders (tenant_id, number, channel, customer_id, contact_name, phone, address,
    zone_id, slot_id, delivery_date, payment_hint, notes, total_usd, created_by)
  values (p_tenant_id, private.next_number(p_tenant_id, 'order'), p_channel, v_customer, v_name, v_phone,
    v_address, p_zone_id, p_slot_id, p_delivery_date, p_payment_hint,
    nullif(left(btrim(p_notes), 300), ''), v_total, auth.uid())
  returning id into v_order;

  insert into public.order_items (order_id, tenant_id, product_id, product_name, qty, unit_price_usd)
  select v_order, p_tenant_id, l.product_id, l.name, l.qty::int, l.price_usd
  from jsonb_to_recordset(v_lines) as l(product_id uuid, name text, qty numeric, price_usd numeric);

  return v_order;
end;
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.orders;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.order_payment_reports;
    exception when duplicate_object then null;
    end;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 10. Grants
-- ---------------------------------------------------------------------
revoke all on function
  public.delete_or_archive_product(uuid),
  public.update_customer(uuid, text, text, text, uuid, text, integer, integer, boolean),
  public.delete_or_archive_customer(uuid),
  public.delete_or_archive_tank(uuid),
  public.delete_or_archive_register(uuid),
  public.restore_default_templates(uuid),
  public.delete_or_archive_maintenance_task(uuid),
  public.delete_quality_check(bigint),
  public.update_staff_member(uuid, uuid, text, public.app_role, boolean, boolean),
  public.remove_staff_member(uuid, uuid)
from public, anon, authenticated;

grant execute on function
  public.delete_or_archive_product(uuid),
  public.update_customer(uuid, text, text, text, uuid, text, integer, integer, boolean),
  public.delete_or_archive_customer(uuid),
  public.delete_or_archive_tank(uuid),
  public.delete_or_archive_register(uuid),
  public.restore_default_templates(uuid),
  public.delete_or_archive_maintenance_task(uuid),
  public.delete_quality_check(bigint),
  public.update_staff_member(uuid, uuid, text, public.app_role, boolean, boolean),
  public.remove_staff_member(uuid, uuid)
to authenticated;
