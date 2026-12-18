create or replace function public.control_create_tenant(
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
  select v_tenant, code from public.modules where tier in ('base', 'pro');

  if p_template = 'water_plant' then
    perform private.apply_water_template(v_tenant, false);
  end if;
  return v_tenant;
end;
$$;

-- The former plan identifiers remain valid for existing Control clients.
insert into public.tenant_modules (tenant_id, module_code, enabled)
select t.id, m.code, true
from public.tenants t cross join public.modules m
where m.tier in ('base', 'pro')
on conflict (tenant_id, module_code) do update set enabled = true
where not public.tenant_modules.enabled;
