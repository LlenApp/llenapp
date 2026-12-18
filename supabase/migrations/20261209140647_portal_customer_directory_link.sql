-- The public portal never receives the directory ID or another customer's details.
alter table private.portal_customer_profiles
  add column customer_id uuid references public.customers(id) on delete set null,
  add column linked_at timestamptz,
  add column linked_by uuid;
create unique index portal_customer_profiles_customer_idx
  on private.portal_customer_profiles(customer_id) where customer_id is not null;
create index portal_customer_profiles_tenant_document_idx
  on private.portal_customer_profiles(tenant_id, identity_document);
create index portal_customer_profiles_tenant_phone_idx
  on private.portal_customer_profiles(tenant_id, phone);

create function private.link_new_portal_customer(p_tenant uuid, p_user uuid)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  v_profile private.portal_customer_profiles;
  v_customer uuid;
begin
  select * into v_profile from private.portal_customer_profiles
  where tenant_id = p_tenant and user_id = p_user for update;
  if v_profile.user_id is null or v_profile.customer_id is not null then return; end if;

  -- The phone and document constraints also serialize races with manual CRM writes.
  insert into public.customers (tenant_id, phone, identity_document, name, address, zone_id)
  values (p_tenant, v_profile.phone, v_profile.identity_document, v_profile.name, v_profile.address, v_profile.zone_id)
  on conflict do nothing returning id into v_customer;
  if v_customer is not null then
    update private.portal_customer_profiles set customer_id = v_customer, linked_at = now(), linked_by = p_user
    where tenant_id = p_tenant and user_id = p_user;
  end if;
end;
$$;

create function private.check_portal_order_customer(p_tenant uuid, p_phone text)
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  v_profile private.portal_customer_profiles;
  v_customer public.customers;
begin
  select * into v_profile from private.portal_customer_profiles
  where tenant_id = p_tenant and user_id = auth.uid() for update;
  if not found then return; end if;

  if p_phone is distinct from v_profile.phone then
    raise exception 'Usa el celular de tu perfil para este pedido' using errcode = 'check_violation';
  end if;
  select * into v_customer from public.customers
  where tenant_id = p_tenant and phone = p_phone for update;
  if v_customer.id is null
     or (v_profile.customer_id is not null and v_profile.customer_id <> v_customer.id)
     or (v_customer.identity_document is not null and v_customer.identity_document <> v_profile.identity_document)
     or exists (
       select 1 from public.customers where tenant_id = p_tenant
       and identity_document = v_profile.identity_document and id <> v_customer.id
     ) then
    raise exception 'Contacta a la planta para confirmar los datos de tu perfil antes de pedir'
      using errcode = 'check_violation';
  end if;
end;
$$;
revoke all on function private.link_new_portal_customer(uuid, uuid),
  private.check_portal_order_customer(uuid, text) from public, anon, authenticated;

create function public.find_order_customer_by_document(p_tenant_id uuid, p_document text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_customer public.customers;
  v_matches uuid[];
  v_doc text := regexp_replace(upper(coalesce(p_document, '')), '[ .-]', '', 'g');
  v_pending boolean := false;
begin
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(p_tenant_id, 'customers') then
    raise exception 'No puedes buscar clientes en esta planta' using errcode = 'insufficient_privilege';
  end if;
  if v_doc ~ '^[0-9]+$' then v_doc := 'V' || v_doc; end if;
  if v_doc !~ '^[VE][1-9][0-9]{5,8}$' then
    raise exception 'Escribe una cédula válida' using errcode = 'check_violation';
  end if;
  select * into v_customer from public.customers
  where tenant_id = p_tenant_id and identity_document = v_doc;
  if not found then
    select array_agg(distinct c.id) into v_matches
    from private.portal_customer_profiles p
    join public.customers c on c.tenant_id = p.tenant_id and c.phone = p.phone
    where p.tenant_id = p_tenant_id and p.identity_document = v_doc
      and (p.customer_id is null or p.customer_id = c.id) and c.identity_document is null;
    if coalesce(cardinality(v_matches), 0) <> 1 then return null; end if;
    select * into v_customer from public.customers where id = v_matches[1];
    v_pending := true;
  end if;
  return jsonb_build_object('id', v_customer.id, 'name', v_customer.name, 'phone', v_customer.phone,
    'address', v_customer.address, 'zone_id', v_customer.zone_id, 'identity_pending', v_pending);
end;
$$;

create function public.get_customer_portal_links(p_customer_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_customer public.customers;
begin
  select * into v_customer from public.customers where id = p_customer_id;
  if v_customer.id is null
     or not private.has_role(v_customer.tenant_id, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(v_customer.tenant_id, 'customers') then
    raise exception 'No puedes ver los vínculos de este cliente' using errcode = 'insufficient_privilege';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'user_id', p.user_id, 'name', p.name, 'phone', p.phone, 'document', p.identity_document, 'email', u.email,
      'linked', coalesce(p.customer_id = v_customer.id and p.phone = v_customer.phone and p.identity_document = v_customer.identity_document, false),
      'can_link', p.phone = v_customer.phone and (v_customer.identity_document is null or p.identity_document = v_customer.identity_document)
        and (p.customer_id is null or p.customer_id = v_customer.id)
        and not exists (select 1 from private.portal_customer_profiles linked
          where linked.customer_id = v_customer.id and linked.user_id <> p.user_id)
        and not exists (select 1 from public.customers other
          where other.tenant_id = v_customer.tenant_id and other.identity_document = p.identity_document and other.id <> v_customer.id)
    ) order by p.updated_at desc), '[]'::jsonb)
    from private.portal_customer_profiles p join auth.users u on u.id = p.user_id
    where p.tenant_id = v_customer.tenant_id and (p.customer_id = v_customer.id or
      (p.customer_id is null and (p.phone = v_customer.phone or p.identity_document = v_customer.identity_document)))
  );
end;
$$;

create function public.confirm_customer_portal_link(p_customer_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_customer public.customers;
  v_profile private.portal_customer_profiles;
begin
  select * into v_customer from public.customers where id = p_customer_id;
  if v_customer.id is null
     or not private.has_role(v_customer.tenant_id, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(v_customer.tenant_id, 'customers') then
    raise exception 'No puedes vincular este cliente' using errcode = 'insufficient_privilege';
  end if;
  select * into v_profile from private.portal_customer_profiles
  where tenant_id = v_customer.tenant_id and user_id = p_user_id for update;
  select * into v_customer from public.customers where id = p_customer_id for update;
  if v_customer.id is null or v_profile.user_id is null
     or (v_profile.customer_id is not null and v_profile.customer_id <> v_customer.id)
     or v_profile.phone <> v_customer.phone
     or (v_customer.identity_document is not null and v_customer.identity_document <> v_profile.identity_document)
     or not exists (select 1 from auth.users where id = v_profile.user_id and email_confirmed_at is not null) then
    raise exception 'Verifica que la cédula y el celular correspondan al mismo cliente' using errcode = 'check_violation';
  end if;
  if v_customer.identity_document is null then
    update public.customers set identity_document = v_profile.identity_document where id = v_customer.id;
  end if;
  update private.portal_customer_profiles set customer_id = v_customer.id, linked_by = auth.uid(), linked_at = now()
  where tenant_id = v_customer.tenant_id and user_id = p_user_id;
end;
$$;

create function public.create_staff_order_for_customer(
  p_tenant_id uuid, p_customer_id uuid, p_name text, p_address text, p_zone_id uuid,
  p_slot_id uuid, p_delivery_date date, p_items jsonb, p_payment_hint text default null, p_notes text default null
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_phone text;
begin
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(p_tenant_id, 'customers') then
    raise exception 'No puedes usar esta ficha de cliente' using errcode = 'insufficient_privilege';
  end if;
  select phone into v_phone from public.customers where tenant_id = p_tenant_id and id = p_customer_id for update;
  if not found then raise exception 'Esta ficha ya no está disponible' using errcode = 'check_violation'; end if;
  return public.create_staff_order(p_tenant_id, v_phone, p_name, p_address, p_zone_id,
    p_slot_id, p_delivery_date, p_items, p_payment_hint, p_notes);
end;
$$;
revoke all on function public.find_order_customer_by_document(uuid, text),
  public.get_customer_portal_links(uuid), public.confirm_customer_portal_link(uuid, uuid),
  public.create_staff_order_for_customer(uuid, uuid, text, text, uuid, uuid, date, jsonb, text, text)
from public, anon;
grant execute on function public.find_order_customer_by_document(uuid, text),
  public.get_customer_portal_links(uuid), public.confirm_customer_portal_link(uuid, uuid),
  public.create_staff_order_for_customer(uuid, uuid, text, text, uuid, uuid, date, jsonb, text, text)
to authenticated;


create or replace function public.save_portal_customer_profile(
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
  perform private.link_new_portal_customer(v_tenant, auth.uid());
  return jsonb_build_object('name', v_name, 'phone', v_phone, 'document', v_doc, 'address', v_address, 'zone_id', p_zone_id);
end;
$$;

create or replace function public.place_web_order(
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

  perform private.check_portal_order_customer(v_tenant, v_phone);
  v_order := private.insert_order(v_tenant, 'web', p_phone, p_name, p_address, p_zone_id, p_slot_id,
    p_delivery_date, p_items, p_payment_hint, p_notes, true);

  insert into private.web_order_log (tenant_id, phone) values (v_tenant, v_phone);

  return private.order_json(v_order) || jsonb_build_object('signature', private.order_signature(v_order));
end;
$$;

-- Profiles created before this migration follow the same collision rules.
do $$
declare
  v_profile record;
begin
  for v_profile in
    select p.tenant_id, p.user_id from private.portal_customer_profiles p
    join auth.users u on u.id = p.user_id
    join public.tenants t on t.id = p.tenant_id
    where u.email_confirmed_at is not null and t.is_active
      and private.module_enabled(p.tenant_id, 'web_orders')
    order by p.tenant_id, p.updated_at, p.user_id
  loop
    perform private.link_new_portal_customer(v_profile.tenant_id, v_profile.user_id);
  end loop;
end;
$$;
