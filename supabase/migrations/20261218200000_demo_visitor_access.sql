-- Public demo: /demo opens the REAL demo plant ("demo-llenapp", Agua Cristalina) as a
-- shared visitor account. The demo-session Edge Function creates that account once and
-- mints a session for each visit with the service role.
--
-- Anyone can get that session, so the database guarantees here that it cannot hurt
-- anything outside the demo plant, cannot change who works there, and that the plant
-- starts clean every night:
--   * private.demo_access      which plant is the demo, its visitor and its demo seller
--   * guard triggers           the visitor cannot touch the company row, staff or modules
--   * portal profiles          the demo portal takes guest orders only (no real emails kept)
--   * private.demo_reset()     nightly purge + catalog/settings restore + sample data
--   * public.demo_begin/...    service-role entry points used by the Edge Function

-- ---------------------------------------------------------------------
-- 1. State
-- ---------------------------------------------------------------------
create table private.demo_access (
  tenant_id       uuid primary key references public.tenants (id) on delete cascade,
  visitor_user_id uuid not null unique references auth.users (id) on delete cascade,
  seller_user_id  uuid references auth.users (id) on delete set null,
  -- What the nightly reset puts back: the catalog and the settings as they were at provisioning.
  catalog         jsonb not null default '[]'::jsonb,
  settings        jsonb not null default '{}'::jsonb,
  reset_at        timestamptz
);

create table private.demo_session_log (
  ip_hash    text not null check (char_length(ip_hash) between 16 and 128),
  created_at timestamptz not null default now()
);
create index demo_session_log_recent_idx on private.demo_session_log (ip_hash, created_at desc);

revoke all on private.demo_access, private.demo_session_log from public, anon, authenticated;

-- The PIN shown on the demo screen for the demo seller.
create function private.demo_seller_pin()
returns text
language sql
immutable
set search_path = ''
as $$ select '2468'::text $$;

create function private.is_demo_visitor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
     and exists (select 1 from private.demo_access where visitor_user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- 2. Guards: what the shared visitor session may never change
-- ---------------------------------------------------------------------
create function private.demo_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_demo_visitor() then
    raise exception 'En la planta de prueba no se puede cambiar el personal ni los módulos'
      using errcode = 'insufficient_privilege';
  end if;
  return coalesce(new, old);
end;
$$;

-- The company row: the visitor may try the plant settings (restored every night),
-- never its identity, its portal link or its license.
create function private.demo_tenant_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_demo_visitor() and (
       tg_op = 'DELETE'
       or new.name is distinct from old.name
       or new.slug is distinct from old.slug
       or new.legal_name is distinct from old.legal_name
       or new.tax_id is distinct from old.tax_id
       or new.timezone is distinct from old.timezone
       or new.is_active is distinct from old.is_active
       or new.license_status is distinct from old.license_status
       or new.license_message is distinct from old.license_message
       or new.license_due is distinct from old.license_due
       or new.license_updated_at is distinct from old.license_updated_at) then
    raise exception 'En la planta de prueba no se puede cambiar el nombre, el enlace ni la licencia de la empresa'
      using errcode = 'insufficient_privilege';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger tenants_demo_guard
  before update or delete on public.tenants
  for each row execute function private.demo_tenant_guard();
create trigger tenant_members_demo_guard
  before insert or update or delete on public.tenant_members
  for each row execute function private.demo_guard();
create trigger tenant_modules_demo_guard
  before insert or update or delete on public.tenant_modules
  for each row execute function private.demo_guard();

-- The demo portal is public: keep it to guest orders so no real email or ID is stored there.
create function private.demo_portal_profile_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from private.demo_access where tenant_id = new.tenant_id) then
    raise exception 'En la planta de prueba se pide como invitado, sin crear perfil'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger portal_customer_profiles_demo_guard
  before insert or update on private.portal_customer_profiles
  for each row execute function private.demo_portal_profile_guard();

-- ---------------------------------------------------------------------
-- 3. Sample data: tanks, recipes, customers and a few orders (idempotent)
-- ---------------------------------------------------------------------
create function private.demo_seed(p_tenant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_zone uuid;
  v_slot uuid;
  v_refill uuid;
  v_small uuid;
begin
  if not exists (select 1 from public.tanks where tenant_id = p_tenant_id) then
    insert into public.tanks (tenant_id, name, capacity_l, water_type, level_l, sort_order) values
      (p_tenant_id, 'Tanque de agua cruda', 10000, 'raw', 7400, 1),
      (p_tenant_id, 'Tanque de agua filtrada', 5000, 'filtered', 3650, 2);
  end if;

  -- Each refill takes its liters from the filtered tank.
  insert into public.product_recipes (product_id, tenant_id, liters_per_unit, consumed_at, apply_loss)
  select p.id, p_tenant_id, r.liters, 'sale', true
  from public.products p
  join (values ('recarga 19 l', 19::numeric), ('recarga 12 l', 12), ('agua 5 l', 5)) as r(name, liters)
    on lower(p.name) = r.name
  where p.tenant_id = p_tenant_id
  on conflict do nothing;

  select id into v_zone from public.delivery_zones
  where tenant_id = p_tenant_id and is_active order by sort_order, name limit 1;
  select id into v_slot from public.delivery_slots
  where tenant_id = p_tenant_id and is_active order by sort_order, name limit 1;

  -- Fictitious customers: 0414-000-00xx numbers are not real lines.
  insert into public.customers (tenant_id, phone, name, address, zone_id, bottles_held, orders_count, last_order_at, notes)
  values
    (p_tenant_id, '584140000011', 'Carmen Rodríguez', 'Av. Principal, edificio Los Samanes, piso 3', v_zone, 2, 14, now() - interval '6 days', 'Cliente de ejemplo'),
    (p_tenant_id, '584140000012', 'Panadería La Espiga', 'Calle 5 con avenida 2, local 4', v_zone, 6, 31, now() - interval '2 days', 'Compra al mayor'),
    (p_tenant_id, '584140000013', 'José Gregorio Pérez', 'Urb. El Paraíso, casa 18', v_zone, 1, 7, now() - interval '12 days', 'Cliente de ejemplo'),
    (p_tenant_id, '584140000014', 'Bodega Don Luis', 'Sector La Pastora, calle Real', v_zone, 4, 22, now() - interval '9 days', 'Recordar los lunes'),
    (p_tenant_id, '584140000015', 'Ana Martínez', 'Res. Mirador, torre B, apto 7-2', v_zone, 1, 3, now() - interval '20 days', 'Cliente de ejemplo')
  on conflict (tenant_id, phone) do nothing;

  if exists (select 1 from public.orders where tenant_id = p_tenant_id) then
    return;
  end if;

  select id into v_refill from public.products
  where tenant_id = p_tenant_id and is_active and lower(name) = 'recarga 19 l' limit 1;
  select id into v_small from public.products
  where tenant_id = p_tenant_id and is_active and lower(name) = 'agua 5 l' limit 1;
  if v_refill is null then
    return;
  end if;

  -- Orders are optional decoration: a catalog edited by visitors must never stop the reset.
  begin
    perform private.insert_order(p_tenant_id, 'phone', '584140000011', 'Carmen Rodríguez',
      'Av. Principal, edificio Los Samanes, piso 3', v_zone, v_slot, private.tenant_today(p_tenant_id),
      jsonb_build_array(jsonb_build_object('product_id', v_refill, 'qty', 2)), 'mobile_payment', null, false);
    perform private.insert_order(p_tenant_id, 'web', '584140000012', 'Panadería La Espiga',
      'Calle 5 con avenida 2, local 4', v_zone, v_slot, private.tenant_today(p_tenant_id),
      jsonb_build_array(jsonb_build_object('product_id', v_refill, 'qty', 6)), 'cash_usd', 'Dejar en la puerta de atrás', false);
    if v_small is not null then
      perform private.insert_order(p_tenant_id, 'phone', '584140000014', 'Bodega Don Luis',
        'Sector La Pastora, calle Real', v_zone, v_slot, private.tenant_today(p_tenant_id),
        jsonb_build_array(jsonb_build_object('product_id', v_refill, 'qty', 3),
                          jsonb_build_object('product_id', v_small, 'qty', 4)), 'cash_ves', null, false);
    end if;
  exception when others then
    null;
  end;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Nightly reset
-- ---------------------------------------------------------------------
create function private.demo_reset()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_demo record;
  v_rates jsonb;
  v_count integer := 0;
begin
  -- Runs from pg_cron with no user; drop any caller claims so the visitor guards stay out of the way.
  perform set_config('request.jwt.claims', '{}', true);
  perform set_config('request.jwt.claim.sub', '', true);

  for v_demo in select * from private.demo_access loop
    -- Keep the official BCV rates: the POS needs today's rate right after the reset.
    select coalesce(jsonb_agg(jsonb_build_object('rate_date', r.rate_date, 'rate_ves', r.rate_ves, 'source', r.source)), '[]'::jsonb)
    into v_rates
    from public.exchange_rates r
    where r.tenant_id = v_demo.tenant_id and r.source <> 'manual'
      and r.rate_date >= private.tenant_today(v_demo.tenant_id) - 7;

    perform private.purge_tenant(v_demo.tenant_id, false);

    insert into public.products
    select * from jsonb_populate_recordset(null::public.products, v_demo.catalog);

    insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source)
    select v_demo.tenant_id, (e ->> 'rate_date')::date, (e ->> 'rate_ves')::numeric, e ->> 'source'
    from jsonb_array_elements(v_rates) e;

    update public.tenants set settings = v_demo.settings where id = v_demo.tenant_id;

    update public.profiles set full_name = 'Visitante de la demo' where id = v_demo.visitor_user_id;
    update public.profiles set full_name = 'María (vendedora)' where id = v_demo.seller_user_id;

    perform private.demo_seed(v_demo.tenant_id);

    -- The shared account: drop old sessions and any second factor a visitor enrolled.
    delete from auth.mfa_factors where user_id = v_demo.visitor_user_id;
    delete from auth.sessions where user_id = v_demo.visitor_user_id and created_at < now() - interval '12 hours';

    update private.demo_access set reset_at = now() where tenant_id = v_demo.tenant_id;
    v_count := v_count + 1;
  end loop;

  delete from private.demo_session_log where created_at < now() - interval '1 day';
  return v_count;
end;
$$;

revoke all on function private.demo_reset() from public, anon, authenticated;
revoke all on function private.demo_seed(uuid) from public, anon, authenticated;
revoke all on function private.demo_guard() from public, anon, authenticated;
revoke all on function private.demo_tenant_guard() from public, anon, authenticated;
revoke all on function private.demo_portal_profile_guard() from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
-- 08:00 UTC = 04:00 in Caracas.
select cron.schedule('demo-nightly-reset', '0 8 * * *', 'select private.demo_reset()');

-- ---------------------------------------------------------------------
-- 5. Entry points for the demo-session Edge Function (service role only)
-- ---------------------------------------------------------------------
-- Rate limit by hashed IP, then report the demo plant and its accounts (null until provisioned).
create function public.demo_begin(p_ip_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recent integer;
  v_demo record;
begin
  if p_ip_hash is null or char_length(p_ip_hash) not between 16 and 128 then
    raise exception 'Solicitud inválida' using errcode = 'check_violation';
  end if;

  select count(*) into v_recent from private.demo_session_log
  where ip_hash = p_ip_hash and created_at > now() - interval '1 hour';
  if v_recent >= 20 then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;
  insert into private.demo_session_log (ip_hash) values (p_ip_hash);

  select d.tenant_id, d.visitor_user_id, d.seller_user_id into v_demo
  from private.demo_access d limit 1;

  -- Before provisioning, report accounts a previous, interrupted first visit already created.
  return jsonb_build_object(
    'ok', true,
    'provisioned', v_demo.tenant_id is not null,
    'tenant_id', coalesce(v_demo.tenant_id, (select id from public.tenants where slug = 'demo-llenapp')),
    'visitor_user_id', coalesce(v_demo.visitor_user_id, (select id from auth.users where email = 'visitante@demo.invalid')),
    'seller_user_id', coalesce(v_demo.seller_user_id, (select id from auth.users where email = 'vendedora@demo.invalid')));
end;
$$;

-- First visit only: link the two new accounts to the demo plant and take the catalog snapshot.
create function public.demo_provision(p_visitor uuid, p_seller uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid;
begin
  select id into v_tenant from public.tenants where slug = 'demo-llenapp';
  if v_tenant is null then
    raise exception 'La planta de prueba no existe' using errcode = 'no_data_found';
  end if;

  insert into public.profiles (id, full_name) values
    (p_visitor, 'Visitante de la demo'),
    (p_seller, 'María (vendedora)')
  on conflict (id) do update set full_name = excluded.full_name;

  insert into public.tenant_members (tenant_id, user_id, role, can_dispatch, is_active)
  values (v_tenant, p_visitor, 'owner', true, true)
  on conflict (tenant_id, user_id) do update set role = 'owner', can_dispatch = true, is_active = true;

  insert into public.tenant_members (tenant_id, user_id, role, can_dispatch, is_active, pin_hash)
  values (v_tenant, p_seller, 'seller', true, true,
          extensions.crypt(private.demo_seller_pin(), extensions.gen_salt('bf', 8)))
  on conflict (tenant_id, user_id) do update
    set role = 'seller', can_dispatch = true, is_active = true, pin_hash = excluded.pin_hash;

  insert into private.demo_access (tenant_id, visitor_user_id, seller_user_id, catalog, settings)
  select v_tenant, p_visitor, p_seller,
         coalesce((select jsonb_agg(to_jsonb(p) order by p.sort_order) from public.products p where p.tenant_id = v_tenant), '[]'::jsonb),
         coalesce((select t.settings from public.tenants t where t.id = v_tenant), '{}'::jsonb)
  on conflict (tenant_id) do update
    set visitor_user_id = excluded.visitor_user_id, seller_user_id = excluded.seller_user_id;

  perform private.demo_seed(v_tenant);
  return v_tenant;
end;
$$;

revoke all on function public.demo_begin(text) from public, anon, authenticated;
revoke all on function public.demo_provision(uuid, uuid) from public, anon, authenticated;
grant execute on function public.demo_begin(text) to service_role;
grant execute on function public.demo_provision(uuid, uuid) to service_role;
