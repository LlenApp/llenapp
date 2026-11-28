-- =====================================================================
-- The provider's portal lives in its OWN project. This project keeps no
-- provider accounts and no provider panel. Instead it exposes a small
-- "control API" that only the server key can call (the `control` Edge
-- Function, which checks a signed request from the provider's portal).
--
--   * Licensing: modules on/off, license status per company
--       active    -> normal
--       warning   -> payment reminder, shown only to the owner
--       suspended -> the business is off (POS, web orders, staff) until it
--                    pays; the owner sees why, staff see "no disponible".
--   * Removes platform_admins, is_platform_admin() and every platform_*
--     function, policy branch and RPC from this project.
-- =====================================================================

-- ---------------------------------------------------------------------
-- License columns (never writable from the app; only the control API).
-- ---------------------------------------------------------------------
alter table public.tenants
  add column license_status text not null default 'active'
    check (license_status in ('active', 'warning', 'suspended')),
  add column license_message text check (char_length(license_message) <= 300),
  add column license_due date,
  add column license_updated_at timestamptz;

-- A suspended company has every module off except the core (so the owner
-- can still sign in and read the notice). RLS and every RPC that checks
-- module_enabled() follow automatically.
create or replace function private.module_enabled(p_tenant_id uuid, p_module text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.tenant_modules tm
    join public.tenants t on t.id = tm.tenant_id
    where tm.tenant_id = p_tenant_id and tm.module_code = p_module and tm.enabled
      and (t.license_status <> 'suspended' or p_module = 'core')
  );
$$;

-- ---------------------------------------------------------------------
-- Remove the platform role from policies.
-- ---------------------------------------------------------------------
drop policy tenants_select on public.tenants;
create policy tenants_select on public.tenants
  for select to authenticated
  using (id in (select private.my_tenant_ids()));

drop policy tenant_modules_select on public.tenant_modules;
create policy tenant_modules_select on public.tenant_modules
  for select to authenticated
  using (tenant_id in (select private.my_tenant_ids()));

drop policy profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using ((select private.can_see_user(id)));

drop policy tenant_members_select on public.tenant_members;
create policy tenant_members_select on public.tenant_members
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
  );

drop policy audit_log_select on public.audit_log;
create policy audit_log_select on public.audit_log
  for select to authenticated
  using (
    tenant_id is not null
    and (select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
  );

-- ---------------------------------------------------------------------
-- Context after login: no platform flag; license per membership.
-- Message and due date go only to owners.
-- ---------------------------------------------------------------------
create or replace function public.get_my_context()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id', auth.uid(),
    'full_name', (select full_name from public.profiles where id = auth.uid()),
    'memberships', coalesce((
      select jsonb_agg(jsonb_build_object(
        'tenant_id', t.id,
        'tenant_name', t.name,
        'tenant_slug', t.slug,
        'role', m.role,
        'can_dispatch', m.can_dispatch,
        'license', case when m.role = 'owner'
          then jsonb_build_object('status', t.license_status, 'message', t.license_message, 'due', t.license_due)
          else jsonb_build_object('status', t.license_status) end,
        'modules', coalesce((
          select jsonb_agg(tm.module_code order by md.sort_order)
          from public.tenant_modules tm
          join public.modules md on md.code = tm.module_code
          where tm.tenant_id = t.id and tm.enabled
            and (t.license_status <> 'suspended' or tm.module_code = 'core')
        ), '[]'::jsonb)
      ) order by t.name)
      from public.tenant_members m
      join public.tenants t on t.id = m.tenant_id
      where m.user_id = auth.uid() and m.is_active and t.is_active
    ), '[]'::jsonb)
  )
  where auth.uid() is not null;
$$;

-- Owner/admin manage their staff (no platform override any more).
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

  insert into public.tenant_members (tenant_id, user_id, role, can_dispatch, is_active)
  values (p_tenant_id, p_user_id, p_role, p_can_dispatch, p_is_active)
  on conflict (tenant_id, user_id) do update
    set role = excluded.role,
        can_dispatch = excluded.can_dispatch,
        is_active = excluded.is_active;
end;
$$;

-- The owner can load the starter catalog for a water plant.
create or replace function public.apply_product_template(p_tenant_id uuid, p_template text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_role(p_tenant_id, array['owner']::public.app_role[]) then
    raise exception 'Solo el dueño puede cargar la plantilla' using errcode = 'insufficient_privilege';
  end if;
  if p_template <> 'water_plant' then
    raise exception 'Plantilla no disponible' using errcode = 'check_violation';
  end if;
  return private.apply_water_template(p_tenant_id, false);
end;
$$;

-- ---------------------------------------------------------------------
-- Drop every platform function, then the role itself.
-- ---------------------------------------------------------------------
drop function public.platform_overview();
drop function public.set_tenant_active(uuid, boolean);
drop function public.onboard_tenant(text, text, uuid, text, text, text, text, text, text);
drop function public.create_demo_tenant();
drop function public.platform_reset_tenant(uuid, text);
drop function public.platform_delete_tenant(uuid, text);
drop function public.platform_tenant_members(uuid);
drop function public.platform_remove_member(uuid, uuid);
drop function public.platform_set_owner(uuid, uuid);
drop function public.create_tenant(text, text, uuid);
drop function public.set_tenant_module(uuid, text, boolean);

drop table public.platform_admins;
drop function private.is_platform_admin();

-- ---------------------------------------------------------------------
-- Control API. Callable ONLY with the server key (service_role), which
-- lives in the `control` Edge Function; that function only acts on a
-- request signed by the provider's portal.
-- ---------------------------------------------------------------------
create function public.control_overview()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'name', t.name, 'slug', t.slug, 'is_active', t.is_active, 'created_at', t.created_at,
    'legal_name', t.legal_name, 'tax_id', t.tax_id, 'phone', t.phone,
    'license', jsonb_build_object('status', t.license_status, 'message', t.license_message,
                                  'due', t.license_due, 'updated_at', t.license_updated_at),
    'modules', coalesce((select jsonb_agg(tm.module_code order by tm.module_code)
                         from public.tenant_modules tm where tm.tenant_id = t.id and tm.enabled), '[]'::jsonb),
    'members', (select count(*) from public.tenant_members m where m.tenant_id = t.id and m.is_active),
    'owner', (select jsonb_build_object('name', coalesce(nullif(p.full_name, ''), ''), 'email', u.email)
              from public.tenant_members m
              join auth.users u on u.id = m.user_id
              left join public.profiles p on p.id = m.user_id
              where m.tenant_id = t.id and m.role = 'owner' and m.is_active
              order by m.created_at limit 1),
    'sales_30d', (select count(*) from public.sales s
                  where s.tenant_id = t.id and s.status = 'completed' and s.created_at > now() - interval '30 days'),
    'usd_30d', (select coalesce(sum(total_usd), 0) from public.sales s
                where s.tenant_id = t.id and s.status = 'completed' and s.created_at > now() - interval '30 days'),
    'orders_30d', (select count(*) from public.orders o
                   where o.tenant_id = t.id and o.status <> 'cancelled' and o.created_at > now() - interval '30 days'),
    'customers', (select count(*) from public.customers c where c.tenant_id = t.id),
    'last_sale_at', (select max(created_at) from public.sales s where s.tenant_id = t.id),
    'last_login_at', (select max(u.last_sign_in_at) from public.tenant_members m join auth.users u on u.id = m.user_id
                      where m.tenant_id = t.id)
  ) order by t.created_at), '[]'::jsonb)
  from public.tenants t;
$$;

create function public.control_modules()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'name', name, 'tier', tier) order by sort_order), '[]'::jsonb)
  from public.modules;
$$;

-- Daily numbers of one company for the last p_days days.
create function public.control_stats(p_tenant_id uuid, p_days integer default 30)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with days as (
    select generate_series(private.tenant_today(p_tenant_id) - (least(greatest(p_days, 1), 120) - 1),
                           private.tenant_today(p_tenant_id), interval '1 day')::date as d
  )
  select jsonb_build_object(
    'days', coalesce((select jsonb_agg(jsonb_build_object(
        'date', d,
        'sales', (select count(*) from public.sales s where s.tenant_id = p_tenant_id and s.status = 'completed'
                    and (s.created_at at time zone 'America/Caracas')::date = d),
        'usd', (select coalesce(sum(total_usd), 0) from public.sales s where s.tenant_id = p_tenant_id and s.status = 'completed'
                    and (s.created_at at time zone 'America/Caracas')::date = d),
        'orders', (select count(*) from public.orders o where o.tenant_id = p_tenant_id and o.status <> 'cancelled'
                    and (o.created_at at time zone 'America/Caracas')::date = d)
      ) order by d) from days), '[]'::jsonb),
    'products', (select count(*) from public.products where tenant_id = p_tenant_id),
    'tanks', (select count(*) from public.tanks where tenant_id = p_tenant_id),
    'customers', (select count(*) from public.customers where tenant_id = p_tenant_id),
    'open_orders', (select count(*) from public.orders where tenant_id = p_tenant_id and status in ('new', 'confirmed', 'dispatched'))
  );
$$;

create function public.control_tenant_members(p_tenant_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', m.user_id, 'role', m.role, 'can_dispatch', m.can_dispatch, 'is_active', m.is_active,
           'full_name', coalesce(nullif(p.full_name, ''), u.raw_user_meta_data ->> 'full_name', ''),
           'email', u.email, 'last_sign_in_at', u.last_sign_in_at)
         order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end, u.email), '[]'::jsonb)
  from public.tenant_members m
  join auth.users u on u.id = m.user_id
  left join public.profiles p on p.id = m.user_id
  where m.tenant_id = p_tenant_id;
$$;

create function public.control_set_module(p_tenant_id uuid, p_module_code text, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_module_code = 'core' and not p_enabled then
    raise exception 'El módulo núcleo no se puede desactivar' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.modules where code = p_module_code) then
    raise exception 'Ese módulo no existe' using errcode = 'foreign_key_violation';
  end if;
  insert into public.tenant_modules (tenant_id, module_code, enabled)
  values (p_tenant_id, p_module_code, p_enabled)
  on conflict (tenant_id, module_code) do update set enabled = excluded.enabled;
end;
$$;

create function public.control_set_license(p_tenant_id uuid, p_status text, p_message text default null, p_due date default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tenants set
    license_status = p_status,
    license_message = nullif(left(btrim(coalesce(p_message, '')), 300), ''),
    license_due = p_due,
    license_updated_at = now()
  where id = p_tenant_id;
  if not found then
    raise exception 'La empresa no existe' using errcode = 'foreign_key_violation';
  end if;
end;
$$;

create function public.control_set_owner(p_tenant_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.tenants where id = p_tenant_id) then
    raise exception 'La empresa no existe' using errcode = 'foreign_key_violation';
  end if;
  insert into public.tenant_members (tenant_id, user_id, role, can_dispatch)
  values (p_tenant_id, p_user_id, 'owner', true)
  on conflict (tenant_id, user_id) do update set role = 'owner', is_active = true;
end;
$$;

create function public.control_remove_member(p_tenant_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.tenant_members where tenant_id = p_tenant_id and user_id = p_user_id;
  if not found then
    raise exception 'Esa persona no está en la empresa' using errcode = 'no_data_found';
  end if;
end;
$$;

create function public.control_reset_tenant(p_tenant_id uuid)
returns jsonb
language sql
security definer
set search_path = ''
as $$ select private.purge_tenant(p_tenant_id, false) $$;

create function public.control_delete_tenant(p_tenant_id uuid)
returns jsonb
language sql
security definer
set search_path = ''
as $$ select private.purge_tenant(p_tenant_id, true) $$;

-- New company in this project (the owner's login is created first by the Edge Function).
create function public.control_create_tenant(
  p_name text,
  p_slug text,
  p_owner_user_id uuid,
  p_plan text,
  p_legal_name text default null,
  p_tax_id text default null,
  p_phone text default null,
  p_address text default null,
  p_template text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid;
begin
  if p_plan not in ('base', 'pro') then
    raise exception 'Plan no válido' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.tenants where slug = lower(btrim(p_slug))) then
    raise exception 'Ya existe una empresa con esa dirección web (%). Elige otra.', lower(btrim(p_slug))
      using errcode = 'unique_violation';
  end if;

  insert into public.tenants (name, slug, legal_name, tax_id, phone, address)
  values (btrim(p_name), lower(btrim(p_slug)), nullif(btrim(p_legal_name), ''), nullif(upper(btrim(p_tax_id)), ''),
          nullif(regexp_replace(coalesce(p_phone, ''), '[\s()-]', '', 'g'), ''), nullif(btrim(p_address), ''))
  returning id into v_tenant;

  insert into public.tenant_members (tenant_id, user_id, role, can_dispatch) values (v_tenant, p_owner_user_id, 'owner', true);
  insert into public.tenant_modules (tenant_id, module_code)
  select v_tenant, code from public.modules where tier = 'base' or (p_plan = 'pro' and tier = 'pro');

  if p_template = 'water_plant' then
    perform private.apply_water_template(v_tenant, false);
  end if;
  return v_tenant;
end;
$$;

revoke all on function
  public.control_overview(),
  public.control_modules(),
  public.control_stats(uuid, integer),
  public.control_tenant_members(uuid),
  public.control_set_module(uuid, text, boolean),
  public.control_set_license(uuid, text, text, date),
  public.control_set_owner(uuid, uuid),
  public.control_remove_member(uuid, uuid),
  public.control_reset_tenant(uuid),
  public.control_delete_tenant(uuid),
  public.control_create_tenant(text, text, uuid, text, text, text, text, text, text)
from public, anon, authenticated;

grant execute on function
  public.control_overview(),
  public.control_modules(),
  public.control_stats(uuid, integer),
  public.control_tenant_members(uuid),
  public.control_set_module(uuid, text, boolean),
  public.control_set_license(uuid, text, text, date),
  public.control_set_owner(uuid, uuid),
  public.control_remove_member(uuid, uuid),
  public.control_reset_tenant(uuid),
  public.control_delete_tenant(uuid),
  public.control_create_tenant(text, text, uuid, text, text, text, text, text, text)
to service_role;
