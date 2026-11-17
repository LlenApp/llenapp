-- =====================================================================
-- Phase 3: web orders, delivery and customers.
--
-- Modules:
--   web_orders -> public portal (anonymous, customer identified by phone)
--   delivery   -> zones, slots, orders, dispatch, driver view, bottles
--   customers  -> customer list and repurchase reminders
--
-- Customers never get an account: the portal calls security-definer RPCs
-- with strict validation and a per-phone hourly limit. Anonymous users
-- cannot read any table.
-- =====================================================================

-- Venezuelan mobile numbers -> 58 + 10 digits (e.g. 0412-1234567 -> 584121234567).
create function private.normalize_phone(p_phone text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
begin
  if v ~ '^0(4[0-9]{2})[0-9]{7}$' then
    v := '58' || substr(v, 2);
  elsif v ~ '^4[0-9]{9}$' then
    v := '58' || v;
  end if;
  if v !~ '^584(12|14|16|24|26|22)[0-9]{7}$' then
    return null;
  end if;
  return v;
end;
$$;

-- ---------------------------------------------------------------------
-- Zones and slots (editable by the owner)
-- ---------------------------------------------------------------------
create table public.delivery_zones (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 60),
  is_active   boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.delivery_slots (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 40),
  is_active   boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger delivery_zones_set_updated_at before update on public.delivery_zones
  for each row execute function private.set_updated_at();
create trigger delivery_slots_set_updated_at before update on public.delivery_slots
  for each row execute function private.set_updated_at();
create trigger delivery_zones_audit after insert or update or delete on public.delivery_zones
  for each row execute function private.audit_row();
create trigger delivery_slots_audit after insert or update or delete on public.delivery_slots
  for each row execute function private.audit_row();

-- ---------------------------------------------------------------------
-- Customers (identified by phone)
-- ---------------------------------------------------------------------
create table public.customers (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      uuid not null references public.tenants (id) on delete cascade,
  phone          text not null check (phone ~ '^58[0-9]{10}$'),
  name           text not null check (char_length(btrim(name)) between 2 and 80),
  address        text check (char_length(address) <= 300),
  zone_id        uuid references public.delivery_zones (id) on delete set null,
  notes          text check (char_length(notes) <= 300),
  bottles_held   integer not null default 0,      -- our bottles currently at the customer's home
  reminder_days  integer check (reminder_days between 1 and 90),  -- null = company default
  orders_count   integer not null default 0,
  last_order_at  timestamptz,
  reminded_at    timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (tenant_id, phone)
);

create index customers_tenant_last_order_idx on public.customers (tenant_id, last_order_at);

create trigger customers_set_updated_at before update on public.customers
  for each row execute function private.set_updated_at();
create trigger customers_audit after insert or update or delete on public.customers
  for each row execute function private.audit_row();

-- ---------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------
alter table public.products add column web_enabled boolean not null default false;

create table public.orders (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null references public.tenants (id) on delete restrict,
  number             bigint not null,
  status             text not null default 'new'
                       check (status in ('new', 'confirmed', 'dispatched', 'delivered', 'cancelled')),
  channel            text not null check (channel in ('web', 'staff')),
  customer_id        uuid not null references public.customers (id) on delete restrict,
  contact_name       text not null,
  phone              text not null check (phone ~ '^58[0-9]{10}$'),
  address            text not null check (char_length(address) between 5 and 300),
  zone_id            uuid references public.delivery_zones (id) on delete set null,
  slot_id            uuid references public.delivery_slots (id) on delete set null,
  delivery_date      date not null,
  payment_hint       text check (payment_hint in ('card', 'mobile_payment', 'cash_ves', 'cash_usd', 'usdt')),
  notes              text check (char_length(notes) <= 300),
  total_usd          numeric(12, 2) not null check (total_usd >= 0),   -- estimate at order time
  driver_id          uuid references auth.users (id),
  sale_id            uuid references public.sales (id),
  bottles_delivered  integer check (bottles_delivered between 0 and 100),
  bottles_collected  integer check (bottles_collected between 0 and 100),
  cancel_reason      text check (char_length(cancel_reason) <= 300),
  created_by         uuid references auth.users (id),                  -- null for web orders
  created_at         timestamptz not null default now(),
  confirmed_at       timestamptz,
  dispatched_at      timestamptz,
  delivered_at       timestamptz,
  cancelled_at       timestamptz,
  unique (tenant_id, number)
);

create index orders_tenant_date_idx on public.orders (tenant_id, delivery_date, status);
create index orders_driver_idx on public.orders (driver_id, delivery_date) where driver_id is not null;

create table public.order_items (
  id              bigint generated always as identity primary key,
  order_id        uuid not null references public.orders (id) on delete restrict,
  tenant_id       uuid not null references public.tenants (id) on delete restrict,
  product_id      uuid not null references public.products (id) on delete restrict,
  product_name    text not null,
  qty             integer not null check (qty between 1 and 50),
  unit_price_usd  numeric(12, 2) not null check (unit_price_usd >= 0)
);

create index order_items_order_idx on public.order_items (order_id);

create trigger orders_audit after insert or update on public.orders
  for each row execute function private.audit_row();
create trigger orders_no_delete before delete on public.orders
  for each row execute function private.sales_no_delete();
create trigger order_items_immutable before update or delete on public.order_items
  for each row execute function private.audit_log_immutable();

-- Hourly limit for anonymous web orders (successful orders only).
create table private.web_order_log (
  id         bigint generated always as identity primary key,
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  phone      text not null,
  created_at timestamptz not null default now()
);
create index web_order_log_recent_idx on private.web_order_log (tenant_id, phone, created_at desc);

-- ---------------------------------------------------------------------
-- WhatsApp templates (wa.me links only, no bots)
-- ---------------------------------------------------------------------
create table public.message_templates (
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  key         text not null check (key in ('order_received', 'order_confirmed', 'order_on_the_way', 'repurchase_reminder')),
  body        text not null check (char_length(btrim(body)) between 5 and 600),
  updated_at  timestamptz not null default now(),
  primary key (tenant_id, key)
);

create trigger message_templates_set_updated_at before update on public.message_templates
  for each row execute function private.set_updated_at();
create trigger message_templates_audit after insert or update on public.message_templates
  for each row execute function private.audit_row();

-- Defaults for every company (new and existing).
create function private.create_delivery_defaults(p_tenant_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.delivery_slots (tenant_id, name, sort_order)
  values (p_tenant_id, 'Mañana', 1), (p_tenant_id, 'Tarde', 2);
  insert into public.delivery_zones (tenant_id, name, sort_order)
  values (p_tenant_id, 'Valencia', 1), (p_tenant_id, 'Naguanagua', 2);
  insert into public.message_templates (tenant_id, key, body) values
    (p_tenant_id, 'order_received', 'Hola {nombre}, recibimos tu pedido N° {numero} en {empresa}. Total aproximado: {total}. Te avisamos cuando salga. Sigue tu pedido aquí: {enlace}'),
    (p_tenant_id, 'order_confirmed', 'Hola {nombre}, tu pedido N° {numero} está confirmado para el turno de la {turno}. Total aproximado: {total}.'),
    (p_tenant_id, 'order_on_the_way', 'Hola {nombre}, tu pedido N° {numero} ya va en camino. Total: {total}.'),
    (p_tenant_id, 'repurchase_reminder', 'Hola {nombre}, te escribimos de {empresa}. ¿Ya te toca recargar el agua? Haz tu pedido aquí: {enlace}')
  on conflict do nothing;
$$;

create function private.tenant_delivery_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.create_delivery_defaults(new.id);
  return new;
end;
$$;

create trigger tenants_delivery_defaults
  after insert on public.tenants
  for each row execute function private.tenant_delivery_defaults();

select private.create_delivery_defaults(id) from public.tenants;

-- ---------------------------------------------------------------------
-- Settings
--   settings.web.max_orders_per_hour : 1..20 (default 3)
--   settings.customers.reminder_days : 1..90 (default 7)
-- ---------------------------------------------------------------------
alter table public.tenants drop constraint tenants_settings_valid;
alter table public.tenants add constraint tenants_settings_valid check (
  (settings #> '{inventory,on_insufficient}' is null
    or settings #>> '{inventory,on_insufficient}' in ('warn', 'block'))
  and (settings #> '{water,refill_loss_pct}' is null
    or (jsonb_typeof(settings #> '{water,refill_loss_pct}') = 'number'
        and (settings #>> '{water,refill_loss_pct}')::numeric between 0 and 20))
  and (settings #> '{web,max_orders_per_hour}' is null
    or (jsonb_typeof(settings #> '{web,max_orders_per_hour}') = 'number'
        and (settings #>> '{web,max_orders_per_hour}')::numeric between 1 and 20))
  and (settings #> '{customers,reminder_days}' is null
    or (jsonb_typeof(settings #> '{customers,reminder_days}') = 'number'
        and (settings #>> '{customers,reminder_days}')::numeric between 1 and 90))
);

-- ---------------------------------------------------------------------
-- Authorization helpers
-- ---------------------------------------------------------------------

-- Owner/admin, or a seller allowed to deliver.
create function private.is_dispatcher(p_tenant_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.tenant_members m
    join public.tenants t on t.id = m.tenant_id
    where m.tenant_id = p_tenant_id and m.user_id = p_user_id and m.is_active and t.is_active
      and (m.role in ('owner', 'admin') or (m.role = 'seller' and m.can_dispatch))
  );
$$;

-- Signed links for the public order tracking page (same key as notes).
create function private.order_signature(p_order_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid;
  v_key bytea;
begin
  select tenant_id into v_tenant from public.orders where id = p_order_id;
  if v_tenant is null then
    return null;
  end if;
  insert into private.tenant_secrets (tenant_id) values (v_tenant) on conflict do nothing;
  select note_key into v_key from private.tenant_secrets where tenant_id = v_tenant;
  return left(encode(extensions.hmac(('order:' || p_order_id::text)::bytea, v_key, 'sha256'), 'hex'), 24);
end;
$$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.delivery_zones    enable row level security;
alter table public.delivery_slots    enable row level security;
alter table public.customers         enable row level security;
alter table public.orders            enable row level security;
alter table public.order_items       enable row level security;
alter table public.message_templates enable row level security;

revoke all on public.delivery_zones, public.delivery_slots, public.customers, public.orders,
  public.order_items, public.message_templates from anon, authenticated;
revoke all on all tables in schema private from public, anon, authenticated;

-- Zones and slots: members read; owner/admin manage.
grant select on public.delivery_zones, public.delivery_slots to authenticated;
grant insert (tenant_id, name, is_active, sort_order) on public.delivery_zones, public.delivery_slots to authenticated;
grant update (name, is_active, sort_order) on public.delivery_zones, public.delivery_slots to authenticated;

create policy delivery_zones_select on public.delivery_zones for select to authenticated
  using (tenant_id in (select private.my_tenant_ids()));
create policy delivery_zones_insert on public.delivery_zones for insert to authenticated
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
              and (select private.module_enabled(tenant_id, 'delivery')));
create policy delivery_zones_update on public.delivery_zones for update to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])))
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])));

create policy delivery_slots_select on public.delivery_slots for select to authenticated
  using (tenant_id in (select private.my_tenant_ids()));
create policy delivery_slots_insert on public.delivery_slots for insert to authenticated
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
              and (select private.module_enabled(tenant_id, 'delivery')));
create policy delivery_slots_update on public.delivery_slots for update to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])))
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])));

-- Customers: owner/admin read and edit (contact data); counters only via RPCs.
grant select on public.customers to authenticated;
grant insert (tenant_id, phone, name, address, zone_id, notes, reminder_days) on public.customers to authenticated;
grant update (name, address, zone_id, notes, reminder_days) on public.customers to authenticated;

create policy customers_select on public.customers for select to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
         and (select private.module_enabled(tenant_id, 'customers')));
create policy customers_insert on public.customers for insert to authenticated
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
              and (select private.module_enabled(tenant_id, 'customers')));
create policy customers_update on public.customers for update to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
         and (select private.module_enabled(tenant_id, 'customers')))
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])));

-- Orders: owner/admin see all; a driver sees the orders assigned to them.
grant select on public.orders, public.order_items to authenticated;

create function private.can_see_order(p_tenant_id uuid, p_driver_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.module_enabled(p_tenant_id, 'delivery') and (
    private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[])
    or (p_driver_id = auth.uid() and private.is_dispatcher(p_tenant_id, auth.uid()))
  );
$$;

create policy orders_select on public.orders for select to authenticated
  using ((select private.can_see_order(tenant_id, driver_id)));
create policy order_items_select on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));

-- Templates: members read (drivers send messages too); owner/admin edit.
grant select on public.message_templates to authenticated;
grant update (body) on public.message_templates to authenticated;

create policy message_templates_select on public.message_templates for select to authenticated
  using (tenant_id in (select private.my_tenant_ids()));
create policy message_templates_update on public.message_templates for update to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])))
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])));

-- products.web_enabled is editable by owner/admin like the other columns.
grant insert (web_enabled) on public.products to authenticated;
grant update (web_enabled) on public.products to authenticated;

-- ---------------------------------------------------------------------
-- Order creation (shared by the web portal and staff phone orders)
-- ---------------------------------------------------------------------
create function private.insert_order(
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
  if not exists (
    select 1 from public.delivery_slots where id = p_slot_id and tenant_id = p_tenant_id and is_active) then
    raise exception 'Elige el turno de entrega' using errcode = 'check_violation';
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

  -- Customer by phone. Existing contact data is kept (staff edits it);
  -- the order keeps its own copy of name and address.
  insert into public.customers (tenant_id, phone, name, address, zone_id)
  values (p_tenant_id, v_phone, v_name, v_address, p_zone_id)
  on conflict (tenant_id, phone) do nothing;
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

create function private.order_json(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id, 'number', o.number, 'status', o.status,
    'delivery_date', o.delivery_date, 'slot', s.name, 'zone', z.name,
    'contact_name', o.contact_name, 'total_usd', o.total_usd,
    'company', jsonb_build_object('name', t.name, 'phone', t.phone),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('name', i.product_name, 'qty', i.qty,
                'unit_price_usd', i.unit_price_usd) order by i.id), '[]'::jsonb)
              from public.order_items i where i.order_id = o.id),
    'created_at', o.created_at, 'dispatched_at', o.dispatched_at, 'delivered_at', o.delivered_at)
  from public.orders o
  join public.tenants t on t.id = o.tenant_id
  left join public.delivery_slots s on s.id = o.slot_id
  left join public.delivery_zones z on z.id = o.zone_id
  where o.id = p_order_id;
$$;

-- ---------------------------------------------------------------------
-- Public RPCs (anonymous portal)
-- ---------------------------------------------------------------------

-- What the portal shows: company, web products with prices, zones, slots.
create function public.get_web_catalog(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', t.name, 'phone', t.phone, 'today', private.tenant_today(t.id),
    'rate_ves', (select r.rate_ves from private.current_rate(t.id) r),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price_usd', p.price_usd)
                       order by p.sort_order, p.name)
      from public.products p where p.tenant_id = t.id and p.is_active and p.web_enabled), '[]'::jsonb),
    'zones', coalesce((
      select jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name) order by z.sort_order, z.name)
      from public.delivery_zones z where z.tenant_id = t.id and z.is_active), '[]'::jsonb),
    'slots', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.sort_order, s.name)
      from public.delivery_slots s where s.tenant_id = t.id and s.is_active), '[]'::jsonb))
  from public.tenants t
  where t.slug = lower(btrim(p_slug)) and t.is_active
    and private.module_enabled(t.id, 'web_orders');
$$;

create function public.place_web_order(
  p_slug text,
  p_phone text,
  p_name text,
  p_address text,
  p_zone_id uuid,
  p_slot_id uuid,
  p_delivery_date date,
  p_items jsonb,
  p_payment_hint text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid;
  v_phone text := private.normalize_phone(p_phone);
  v_max integer;
  v_recent integer;
  v_order uuid;
begin
  select id, coalesce((settings #>> '{web,max_orders_per_hour}')::int, 3) into v_tenant, v_max
  from public.tenants
  where slug = lower(btrim(p_slug)) and is_active;

  if v_tenant is null or not private.module_enabled(v_tenant, 'web_orders') then
    raise exception 'Esta empresa no recibe pedidos por la web' using errcode = 'insufficient_privilege';
  end if;

  -- Per phone and per company hourly limits (anti-spam).
  if v_phone is not null then
    select count(*) into v_recent from private.web_order_log
    where tenant_id = v_tenant and phone = v_phone and created_at > now() - interval '1 hour';
    if v_recent >= v_max then
      raise exception 'Ya hiciste varios pedidos en la última hora. Si necesitas algo más, escríbenos por WhatsApp.'
        using errcode = 'check_violation';
    end if;
  end if;
  if (select count(*) from private.web_order_log
      where tenant_id = v_tenant and created_at > now() - interval '1 hour') >= 200 then
    raise exception 'Estamos recibiendo muchos pedidos. Intenta en unos minutos.' using errcode = 'check_violation';
  end if;

  v_order := private.insert_order(v_tenant, 'web', p_phone, p_name, p_address, p_zone_id, p_slot_id,
    p_delivery_date, p_items, p_payment_hint, p_notes, true);

  insert into private.web_order_log (tenant_id, phone) values (v_tenant, v_phone);

  return private.order_json(v_order) || jsonb_build_object('signature', private.order_signature(v_order));
end;
$$;

create function public.get_public_order(p_order_id uuid, p_signature text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_order_id is null or p_signature is null or p_signature !~ '^[0-9a-f]{24}$' then
    return null;
  end if;
  if private.order_signature(p_order_id) is distinct from p_signature then
    return null;
  end if;
  return private.order_json(p_order_id);
end;
$$;

-- ---------------------------------------------------------------------
-- Staff RPCs
-- ---------------------------------------------------------------------
create function public.create_staff_order(
  p_tenant_id uuid,
  p_phone text,
  p_name text,
  p_address text,
  p_zone_id uuid,
  p_slot_id uuid,
  p_delivery_date date,
  p_items jsonb,
  p_payment_hint text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order uuid;
begin
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(p_tenant_id, 'delivery') then
    raise exception 'Solo el dueño o un administrador puede cargar pedidos' using errcode = 'insufficient_privilege';
  end if;
  v_order := private.insert_order(p_tenant_id, 'staff', p_phone, p_name, p_address, p_zone_id, p_slot_id,
    p_delivery_date, p_items, p_payment_hint, p_notes, false);
  return private.order_json(v_order) || jsonb_build_object('signature', private.order_signature(v_order));
end;
$$;

-- Signed tracking link for staff (to send by WhatsApp).
create function public.get_order_signature(p_order_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
begin
  select tenant_id, driver_id into v_order from public.orders where id = p_order_id;
  if v_order.tenant_id is null or not private.can_see_order(v_order.tenant_id, v_order.driver_id) then
    raise exception 'No puedes ver este pedido' using errcode = 'insufficient_privilege';
  end if;
  return private.order_signature(p_order_id);
end;
$$;

-- Move an order forward: confirm (choose slot/date/driver) or dispatch.
create function public.update_order(
  p_order_id uuid,
  p_status text,
  p_driver_id uuid default null,
  p_slot_id uuid default null,
  p_delivery_date date default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_admin boolean;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'El pedido no existe' using errcode = 'foreign_key_violation';
  end if;
  v_admin := private.has_role(v_order.tenant_id, array['owner', 'admin']::public.app_role[]);

  -- The assigned driver may only mark their own order as "on the way".
  if not v_admin and not (p_status = 'dispatched' and v_order.driver_id = auth.uid()
                          and private.is_dispatcher(v_order.tenant_id, auth.uid())) then
    raise exception 'No tienes permiso para cambiar este pedido' using errcode = 'insufficient_privilege';
  end if;
  if not private.module_enabled(v_order.tenant_id, 'delivery') then
    raise exception 'El módulo de despacho no está activo' using errcode = 'insufficient_privilege';
  end if;
  if v_order.status in ('delivered', 'cancelled') then
    raise exception 'Este pedido ya está cerrado' using errcode = 'check_violation';
  end if;
  if p_status not in ('confirmed', 'dispatched') then
    raise exception 'Estado no válido' using errcode = 'check_violation';
  end if;
  if p_driver_id is not null and not private.is_dispatcher(v_order.tenant_id, p_driver_id) then
    raise exception 'Esa persona no tiene permiso para repartir' using errcode = 'check_violation';
  end if;
  if p_slot_id is not null and not exists (
    select 1 from public.delivery_slots where id = p_slot_id and tenant_id = v_order.tenant_id) then
    raise exception 'Turno no válido' using errcode = 'check_violation';
  end if;
  if p_status = 'dispatched' and coalesce(p_driver_id, v_order.driver_id) is null then
    raise exception 'Asigna un repartidor antes de despachar' using errcode = 'check_violation';
  end if;

  update public.orders set
    status = p_status,
    driver_id = coalesce(p_driver_id, driver_id),
    slot_id = coalesce(p_slot_id, slot_id),
    delivery_date = coalesce(p_delivery_date, delivery_date),
    confirmed_at = coalesce(confirmed_at, now()),
    dispatched_at = case when p_status = 'dispatched' then coalesce(dispatched_at, now()) else dispatched_at end
  where id = p_order_id;
end;
$$;

create function public.cancel_order(p_order_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null
     or not private.has_role(v_order.tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'Solo el dueño o un administrador puede cancelar pedidos' using errcode = 'insufficient_privilege';
  end if;
  if v_order.status in ('delivered', 'cancelled') then
    raise exception 'Este pedido ya está cerrado' using errcode = 'check_violation';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'Escribe el motivo de la cancelación' using errcode = 'check_violation';
  end if;
  update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = left(btrim(p_reason), 300)
  where id = p_order_id;
end;
$$;

-- Delivery = a normal sale (same price/rate/payment rules), registered in the
-- driver's open cash shift, plus the bottle count for the customer.
create function public.deliver_order(
  p_order_id uuid,
  p_payments jsonb,
  p_change_usd numeric,
  p_change_ves numeric,
  p_register_id uuid,
  p_bottles_delivered integer,
  p_bottles_collected integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_items jsonb;
  v_sale jsonb;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'El pedido no existe' using errcode = 'foreign_key_violation';
  end if;
  if not (private.has_role(v_order.tenant_id, array['owner', 'admin']::public.app_role[])
          or (v_order.driver_id = auth.uid() and private.is_dispatcher(v_order.tenant_id, auth.uid()))) then
    raise exception 'Este pedido no está asignado a ti' using errcode = 'insufficient_privilege';
  end if;
  if v_order.status = 'delivered' then
    return public.create_sale(v_order.tenant_id, v_order.id, '[]'::jsonb, '[]'::jsonb);  -- idempotent retry
  end if;
  if v_order.status = 'cancelled' then
    raise exception 'Este pedido fue cancelado' using errcode = 'check_violation';
  end if;
  if coalesce(p_bottles_delivered, -1) < 0 or coalesce(p_bottles_collected, -1) < 0
     or p_bottles_delivered > 100 or p_bottles_collected > 100 then
    raise exception 'Escribe los botellones entregados y recogidos (0 si no hubo)' using errcode = 'check_violation';
  end if;

  select jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty) order by id) into v_items
  from public.order_items where order_id = p_order_id;

  -- The sale id is the order id: a retried delivery never creates two sales.
  v_sale := public.create_sale(v_order.tenant_id, v_order.id, v_items, p_payments,
    coalesce(p_change_usd, 0), coalesce(p_change_ves, 0), null, v_order.contact_name, v_order.phone, p_register_id);

  update public.orders set
    status = 'delivered', delivered_at = now(), sale_id = v_order.id,
    driver_id = coalesce(driver_id, auth.uid()),
    dispatched_at = coalesce(dispatched_at, now()), confirmed_at = coalesce(confirmed_at, now()),
    bottles_delivered = p_bottles_delivered, bottles_collected = p_bottles_collected
  where id = p_order_id;

  update public.customers set
    bottles_held = greatest(bottles_held + p_bottles_delivered - p_bottles_collected, 0),
    orders_count = orders_count + 1,
    last_order_at = now()
  where id = v_order.customer_id;

  return v_sale;
end;
$$;

-- Customers whose repurchase reminder is due today.
create function public.get_due_reminders(p_tenant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_default integer;
begin
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(p_tenant_id, 'customers') then
    raise exception 'No tienes permiso para ver clientes' using errcode = 'insufficient_privilege';
  end if;
  select coalesce((settings #>> '{customers,reminder_days}')::int, 7) into v_default
  from public.tenants where id = p_tenant_id;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'phone', c.phone, 'last_order_at', c.last_order_at,
      'days', coalesce(c.reminder_days, v_default), 'bottles_held', c.bottles_held) order by c.last_order_at)
    from public.customers c
    where c.tenant_id = p_tenant_id
      and c.last_order_at is not null
      and c.last_order_at + make_interval(days => coalesce(c.reminder_days, v_default)) <= now()
      and (c.reminded_at is null or c.reminded_at < c.last_order_at)
      and not exists (select 1 from public.orders o
                      where o.customer_id = c.id and o.status in ('new', 'confirmed', 'dispatched'))
  ), '[]'::jsonb);
end;
$$;

create function public.mark_reminded(p_customer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid;
begin
  select tenant_id into v_tenant from public.customers where id = p_customer_id;
  if v_tenant is null or not private.has_role(v_tenant, array['owner', 'admin']::public.app_role[]) then
    raise exception 'No tienes permiso' using errcode = 'insufficient_privilege';
  end if;
  update public.customers set reminded_at = now() where id = p_customer_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------
revoke all on function
  private.normalize_phone(text),
  private.create_delivery_defaults(uuid),
  private.tenant_delivery_defaults(),
  private.order_signature(uuid),
  private.insert_order(uuid, text, text, text, text, uuid, uuid, date, jsonb, text, text, boolean),
  private.order_json(uuid)
from public, anon, authenticated;
grant execute on function private.is_dispatcher(uuid, uuid), private.can_see_order(uuid, uuid) to authenticated;
revoke execute on function private.is_dispatcher(uuid, uuid), private.can_see_order(uuid, uuid) from public, anon;

revoke all on function
  public.get_web_catalog(text),
  public.place_web_order(text, text, text, text, uuid, uuid, date, jsonb, text, text),
  public.get_public_order(uuid, text),
  public.create_staff_order(uuid, text, text, text, uuid, uuid, date, jsonb, text, text),
  public.get_order_signature(uuid),
  public.update_order(uuid, text, uuid, uuid, date),
  public.cancel_order(uuid, text),
  public.deliver_order(uuid, jsonb, numeric, numeric, uuid, integer, integer),
  public.get_due_reminders(uuid),
  public.mark_reminded(uuid)
from public, anon;

-- Portal: anonymous visitors.
grant execute on function
  public.get_web_catalog(text),
  public.place_web_order(text, text, text, text, uuid, uuid, date, jsonb, text, text),
  public.get_public_order(uuid, text)
to anon, authenticated;

grant execute on function
  public.create_staff_order(uuid, text, text, text, uuid, uuid, date, jsonb, text, text),
  public.get_order_signature(uuid),
  public.update_order(uuid, text, uuid, uuid, date),
  public.cancel_order(uuid, text),
  public.deliver_order(uuid, jsonb, numeric, numeric, uuid, integer, integer),
  public.get_due_reminders(uuid),
  public.mark_reminded(uuid)
to authenticated;
