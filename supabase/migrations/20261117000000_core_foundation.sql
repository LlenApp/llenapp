-- =====================================================================
-- Core foundation: tenants, modules, members & roles, audit log.
-- Industry-agnostic: nothing here knows about water.
--
-- Security model
--   * RLS enabled on every table in `public`.
--   * Helper functions live in the `private` schema, which is NOT exposed
--     through the API, so clients cannot call them directly.
--   * Platform admins (superadmin) are in `platform_admins`; tenant staff
--     (owner/admin/seller) are in `tenant_members`.
--   * Writes to sensitive tables happen through RPCs that validate role
--     and tenant (security definer).
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated, anon;

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type public.app_role as enum ('owner', 'admin', 'seller');
create type public.module_tier as enum ('base', 'pro', 'addon');

-- ---------------------------------------------------------------------
-- Generic updated_at trigger
-- ---------------------------------------------------------------------
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Tenants (companies)
-- ---------------------------------------------------------------------
create table public.tenants (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 2 and 120),
  slug        text not null unique check (slug ~ '^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$'),
  legal_name  text check (char_length(legal_name) <= 160),
  tax_id      text check (char_length(tax_id) <= 20),          -- RIF
  phone       text check (phone ~ '^\+?[0-9]{7,15}$'),
  address     text check (char_length(address) <= 300),
  timezone    text not null default 'America/Caracas',
  settings    jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger tenants_set_updated_at
  before update on public.tenants
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------
-- Module catalog (global, read-only for clients)
-- ---------------------------------------------------------------------
create table public.modules (
  code        text primary key check (code ~ '^[a-z][a-z0-9_]{1,39}$'),
  name        text not null,
  description text,
  tier        public.module_tier not null,
  sort_order  integer not null default 0
);

insert into public.modules (code, name, description, tier, sort_order) values
  ('core',            'Núcleo',                  'Empresa, usuarios, roles y auditoría',                'base',   10),
  ('pos',             'Punto de venta',          'Ventas en planta con PIN por vendedor',               'base',   20),
  ('water_inventory', 'Inventario de agua',      'Tanques, recetas, filtrado y producción',            'base',   30),
  ('cash',            'Caja',                    'Turnos, cierres y verificación de pagos',            'base',   40),
  ('reports',         'Reportes básicos',        'Ventas, caja e inventario',                          'base',   50),
  ('web_orders',      'Pedidos web',             'Portal del cliente (PWA)',                           'pro',    60),
  ('delivery',        'Despacho',                'Kanban, manifiesto y vista del repartidor',          'pro',    70),
  ('customers',       'Clientes',                'Fichas y recordatorio de recompra',                  'pro',    80),
  ('quality',         'Calidad y mantenimiento', 'Controles de calidad y mantenimiento de equipos',    'pro',    90),
  ('fiscal',          'Fiscal',                  'IVA y número de control',                            'addon', 100),
  ('whatsapp_api',    'WhatsApp API oficial',    'Mensajes por la API oficial de WhatsApp',            'addon', 110),
  ('multi_branch',    'Multisucursal',           'Varias sucursales por empresa',                      'addon', 120);

-- ---------------------------------------------------------------------
-- Modules enabled per tenant
-- ---------------------------------------------------------------------
create table public.tenant_modules (
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  module_code text not null references public.modules (code),
  enabled     boolean not null default true,
  updated_at  timestamptz not null default now(),
  primary key (tenant_id, module_code)
);

create trigger tenant_modules_set_updated_at
  before update on public.tenant_modules
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------
-- Profiles (one per auth user, personal data only)
-- ---------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  full_name   text not null default '' check (char_length(full_name) <= 120),
  phone       text check (phone ~ '^\+?[0-9]{7,15}$'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- Create the profile automatically when an auth user is created.
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(left(new.raw_user_meta_data ->> 'full_name', 120), ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------
-- Platform admins (superadmin = the platform provider)
-- ---------------------------------------------------------------------
create table public.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Tenant members (staff and their role in each company)
-- ---------------------------------------------------------------------
create table public.tenant_members (
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  role         public.app_role not null,
  can_dispatch boolean not null default false,  -- seller who also delivers by motorbike
  pin_hash     text,                            -- bcrypt hash of the 4-digit POS PIN
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

create index tenant_members_user_id_idx on public.tenant_members (user_id);

create trigger tenant_members_set_updated_at
  before update on public.tenant_members
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------
-- Audit log (append-only, filled by triggers only)
-- ---------------------------------------------------------------------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  tenant_id   uuid,  -- no FK: audit rows must survive tenant deletion
  table_name  text not null,
  record_id   text,
  action      text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  old_data    jsonb,
  new_data    jsonb,
  actor_id    uuid,
  created_at  timestamptz not null default now()
);

create index audit_log_tenant_created_idx on public.audit_log (tenant_id, created_at desc);

-- Nobody can modify or delete audit rows, not even the service role.
create function private.audit_log_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only'
    using errcode = 'insufficient_privilege';
end;
$$;

create trigger audit_log_no_update_delete
  before update or delete on public.audit_log
  for each row execute function private.audit_log_immutable();

create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function private.audit_log_immutable();

-- Generic row audit trigger. Secrets (pin_hash) are never copied.
create function private.audit_row()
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
  -- Skip no-op updates.
  if tg_op = 'UPDATE' and (v_old - 'updated_at') = (v_new - 'updated_at') then
    return null;
  end if;

  v_tenant := case
    when tg_table_name = 'tenants' then (v_row ->> 'id')::uuid
    else (v_row ->> 'tenant_id')::uuid
  end;

  v_record := coalesce(
    v_row ->> 'id',
    concat_ws(':', v_row ->> 'tenant_id', coalesce(v_row ->> 'user_id', v_row ->> 'module_code'))
  );

  insert into public.audit_log (tenant_id, table_name, record_id, action, old_data, new_data, actor_id)
  values (v_tenant, tg_table_name, v_record, tg_op, v_old, v_new, auth.uid());

  return null;
end;
$$;

create trigger tenants_audit
  after insert or update or delete on public.tenants
  for each row execute function private.audit_row();
create trigger tenant_modules_audit
  after insert or update or delete on public.tenant_modules
  for each row execute function private.audit_row();
create trigger tenant_members_audit
  after insert or update or delete on public.tenant_members
  for each row execute function private.audit_row();
create trigger platform_admins_audit
  after insert or update or delete on public.platform_admins
  for each row execute function private.audit_row();

-- ---------------------------------------------------------------------
-- Authorization helpers (private schema, security definer to avoid
-- recursive RLS; all read-only and stable)
-- ---------------------------------------------------------------------
create function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.platform_admins where user_id = auth.uid()
  );
$$;

-- Tenants where the current user is an active member of an active tenant.
create function private.my_tenant_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.tenant_id
  from public.tenant_members m
  join public.tenants t on t.id = m.tenant_id
  where m.user_id = auth.uid()
    and m.is_active
    and t.is_active;
$$;

create function private.has_role(p_tenant_id uuid, p_roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.tenant_members m
    join public.tenants t on t.id = m.tenant_id
    where m.tenant_id = p_tenant_id
      and m.user_id = auth.uid()
      and m.is_active
      and t.is_active
      and m.role = any (p_roles)
  );
$$;

-- Used by RLS on every module table: data is only reachable while the
-- module is enabled for that tenant (not just hidden in the UI).
create function private.module_enabled(p_tenant_id uuid, p_module text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.tenant_modules
    where tenant_id = p_tenant_id and module_code = p_module and enabled
  );
$$;

-- Users that share at least one tenant with the current user.
create function private.can_see_user(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id = auth.uid()
    or exists (
      select 1 from public.tenant_members m
      where m.user_id = p_user_id
        and m.tenant_id in (select private.my_tenant_ids())
    );
$$;

revoke all on all functions in schema private from public, anon;
grant execute on function
  private.is_platform_admin(),
  private.my_tenant_ids(),
  private.has_role(uuid, public.app_role[]),
  private.module_enabled(uuid, text),
  private.can_see_user(uuid)
to authenticated;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.tenants          enable row level security;
alter table public.modules          enable row level security;
alter table public.tenant_modules   enable row level security;
alter table public.profiles         enable row level security;
alter table public.platform_admins  enable row level security;
alter table public.tenant_members   enable row level security;
alter table public.audit_log        enable row level security;

-- Start from zero privileges; grant only what each policy needs.
revoke all on public.tenants, public.modules, public.tenant_modules, public.profiles,
  public.platform_admins, public.tenant_members, public.audit_log
  from anon, authenticated;

-- tenants: members read their company; owner edits basic data.
grant select on public.tenants to authenticated;
grant update (name, legal_name, tax_id, phone, address, timezone, settings)
  on public.tenants to authenticated;

create policy tenants_select on public.tenants
  for select to authenticated
  using (
    id in (select private.my_tenant_ids())
    or (select private.is_platform_admin())
  );

create policy tenants_update_owner on public.tenants
  for update to authenticated
  using ((select private.has_role(id, array['owner']::public.app_role[])))
  with check ((select private.has_role(id, array['owner']::public.app_role[])));

-- modules: catalog readable by any signed-in user.
grant select on public.modules to authenticated;
create policy modules_select on public.modules
  for select to authenticated
  using (true);

-- tenant_modules: members read; changes only through platform RPCs.
grant select on public.tenant_modules to authenticated;
create policy tenant_modules_select on public.tenant_modules
  for select to authenticated
  using (
    tenant_id in (select private.my_tenant_ids())
    or (select private.is_platform_admin())
  );

-- profiles: see yourself and your coworkers; edit only yourself.
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

create policy profiles_select on public.profiles
  for select to authenticated
  using (
    (select private.can_see_user(id))
    or (select private.is_platform_admin())
  );

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- platform_admins: a platform admin can see the list; nobody writes via API.
grant select on public.platform_admins to authenticated;
create policy platform_admins_select on public.platform_admins
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_platform_admin()));

-- tenant_members: everyone sees their own row; owner/admin see the team.
-- pin_hash is never readable from the API (column privileges).
grant select (tenant_id, user_id, role, can_dispatch, is_active, created_at, updated_at)
  on public.tenant_members to authenticated;

create policy tenant_members_select on public.tenant_members
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
    or (select private.is_platform_admin())
  );

-- audit_log: owner/admin of the tenant and platform admins can read.
grant select on public.audit_log to authenticated;
create policy audit_log_select on public.audit_log
  for select to authenticated
  using (
    (tenant_id is not null
      and (select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])))
    or (select private.is_platform_admin())
  );

-- ---------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------

-- Everything the app needs after login, in one call.
create function public.get_my_context()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'user_id', auth.uid(),
    'full_name', (select full_name from public.profiles where id = auth.uid()),
    'is_platform_admin', private.is_platform_admin(),
    'memberships', coalesce((
      select jsonb_agg(jsonb_build_object(
        'tenant_id', t.id,
        'tenant_name', t.name,
        'tenant_slug', t.slug,
        'role', m.role,
        'can_dispatch', m.can_dispatch,
        'modules', coalesce((
          select jsonb_agg(tm.module_code order by md.sort_order)
          from public.tenant_modules tm
          join public.modules md on md.code = tm.module_code
          where tm.tenant_id = t.id and tm.enabled
        ), '[]'::jsonb)
      ) order by t.name)
      from public.tenant_members m
      join public.tenants t on t.id = m.tenant_id
      where m.user_id = auth.uid() and m.is_active and t.is_active
    ), '[]'::jsonb)
  )
  where auth.uid() is not null;
$$;

-- Platform admin: create a company with its owner and the base modules.
create function public.create_tenant(
  p_name text,
  p_slug text,
  p_owner_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant_id uuid;
begin
  if not private.is_platform_admin() then
    raise exception 'Solo el administrador de la plataforma puede crear empresas'
      using errcode = 'insufficient_privilege';
  end if;

  if not exists (select 1 from auth.users where id = p_owner_user_id) then
    raise exception 'El usuario dueño no existe' using errcode = 'foreign_key_violation';
  end if;

  insert into public.tenants (name, slug)
  values (btrim(p_name), lower(btrim(p_slug)))
  returning id into v_tenant_id;

  insert into public.tenant_members (tenant_id, user_id, role)
  values (v_tenant_id, p_owner_user_id, 'owner');

  insert into public.tenant_modules (tenant_id, module_code)
  select v_tenant_id, code from public.modules where tier = 'base';

  return v_tenant_id;
end;
$$;

-- Platform admin: turn a module on or off for a company.
create function public.set_tenant_module(
  p_tenant_id uuid,
  p_module_code text,
  p_enabled boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Solo el administrador de la plataforma puede cambiar módulos'
      using errcode = 'insufficient_privilege';
  end if;

  if p_module_code = 'core' and not p_enabled then
    raise exception 'El módulo núcleo no se puede desactivar'
      using errcode = 'check_violation';
  end if;

  insert into public.tenant_modules (tenant_id, module_code, enabled)
  values (p_tenant_id, p_module_code, p_enabled)
  on conflict (tenant_id, module_code) do update set enabled = excluded.enabled;
end;
$$;

-- Owner/admin: add an existing user to the company or change their role.
-- Rules: only an owner can create or modify owners; nobody changes their own role.
create function public.upsert_tenant_member(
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
  if not (private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[])
          or private.is_platform_admin()) then
    raise exception 'No tienes permiso para gestionar el personal de esta empresa'
      using errcode = 'insufficient_privilege';
  end if;

  if p_user_id = auth.uid() and not private.is_platform_admin() then
    raise exception 'No puedes cambiar tu propio rol' using errcode = 'insufficient_privilege';
  end if;

  select role into v_current_role
  from public.tenant_members
  where tenant_id = p_tenant_id and user_id = p_user_id;

  if (p_role = 'owner' or v_current_role = 'owner')
     and not (private.has_role(p_tenant_id, array['owner']::public.app_role[])
              or private.is_platform_admin()) then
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

revoke all on function
  public.get_my_context(),
  public.create_tenant(text, text, uuid),
  public.set_tenant_module(uuid, text, boolean),
  public.upsert_tenant_member(uuid, uuid, public.app_role, boolean, boolean)
from public, anon;

grant execute on function
  public.get_my_context(),
  public.create_tenant(text, text, uuid),
  public.set_tenant_module(uuid, text, boolean),
  public.upsert_tenant_member(uuid, uuid, public.app_role, boolean, boolean)
to authenticated;

-- New functions in public are not executable by anon unless granted explicitly.
alter default privileges in schema public revoke execute on functions from public, anon;
