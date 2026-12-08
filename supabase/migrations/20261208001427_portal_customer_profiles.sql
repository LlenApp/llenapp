create table private.portal_customer_profiles (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  identity_document text not null check (identity_document ~ '^[VE][1-9][0-9]{5,8}$'),
  name text not null check (char_length(name) between 2 and 80),
  phone text not null check (phone ~ '^584(12|14|16|24|26|22)[0-9]{7}$'),
  address text not null check (char_length(address) between 5 and 300),
  zone_id uuid references public.delivery_zones(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);
create index portal_customer_profiles_user_idx on private.portal_customer_profiles(user_id);
create index portal_customer_profiles_zone_idx on private.portal_customer_profiles(zone_id);
alter table private.portal_customer_profiles enable row level security;
revoke all on private.portal_customer_profiles from public, anon, authenticated;

-- A verified email provides access only to its own profile in the requested plant.
-- A document or telephone number never grants access to another customer's data.
create function private.portal_profile_tenant(p_slug text)
returns uuid
language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_tenant uuid;
begin
  if not exists (
    select 1 from auth.users u
    where u.id = auth.uid() and u.email_confirmed_at is not null
      and u.email = auth.jwt() ->> 'email'
  ) then
    raise exception 'Verifica tu correo para usar tu perfil' using errcode = 'insufficient_privilege';
  end if;
  select t.id into v_tenant from public.tenants t
  where t.slug = lower(btrim(p_slug)) and t.is_active and private.module_enabled(t.id, 'web_orders');
  if v_tenant is null then
    raise exception 'Este portal no está disponible' using errcode = 'check_violation';
  end if;
  return v_tenant;
end;
$$;
revoke all on function private.portal_profile_tenant(text) from public, anon, authenticated;

create function public.get_portal_customer_profile(p_slug text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_tenant uuid := private.portal_profile_tenant(p_slug);
  v_profile jsonb;
begin
  select jsonb_build_object('name', p.name, 'phone', p.phone, 'document', p.identity_document,
    'address', p.address, 'zone_id', z.id) into v_profile
  from private.portal_customer_profiles p
  left join public.delivery_zones z on z.id = p.zone_id and z.tenant_id = p.tenant_id and z.is_active
  where p.tenant_id = v_tenant and p.user_id = auth.uid();
  return v_profile;
end;
$$;

create function public.save_portal_customer_profile(
  p_slug text, p_name text, p_phone text, p_document text, p_address text, p_zone_id uuid
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_tenant uuid := private.portal_profile_tenant(p_slug);
  v_phone text := private.normalize_phone(p_phone);
  v_name text := btrim(coalesce(p_name, ''));
  v_address text := btrim(coalesce(p_address, ''));
  v_doc text := regexp_replace(upper(coalesce(p_document, '')), '[ .-]', '', 'g');
begin
  if v_doc ~ '^[0-9]+$' then v_doc := 'V' || v_doc; end if;
  if v_doc !~ '^[VE][1-9][0-9]{5,8}$' then
    raise exception 'Escribe una cédula válida' using errcode = 'check_violation';
  end if;
  if v_phone is null or char_length(v_name) not between 2 and 80 or char_length(v_address) not between 5 and 300 then
    raise exception 'Revisa el nombre, el celular y la dirección' using errcode = 'check_violation';
  end if;
  if p_zone_id is not null and not exists (
    select 1 from public.delivery_zones where id = p_zone_id and tenant_id = v_tenant and is_active
  ) then
    raise exception 'Elige una zona válida de esta planta' using errcode = 'check_violation';
  end if;
  insert into private.portal_customer_profiles (tenant_id, user_id, identity_document, name, phone, address, zone_id)
  values (v_tenant, auth.uid(), v_doc, v_name, v_phone, v_address, p_zone_id)
  on conflict (tenant_id, user_id) do update set
    identity_document = excluded.identity_document, name = excluded.name, phone = excluded.phone,
    address = excluded.address, zone_id = excluded.zone_id, updated_at = now();
  return jsonb_build_object('name', v_name, 'phone', v_phone, 'document', v_doc, 'address', v_address, 'zone_id', p_zone_id);
end;
$$;
revoke all on function public.get_portal_customer_profile(text),
  public.save_portal_customer_profile(text, text, text, text, text, uuid) from public, anon;
grant execute on function public.get_portal_customer_profile(text),
  public.save_portal_customer_profile(text, text, text, text, text, uuid) to authenticated;
