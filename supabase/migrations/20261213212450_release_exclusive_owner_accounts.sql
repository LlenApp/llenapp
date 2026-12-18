-- Permanent company removal also releases owner logins exclusive to that company.
-- A reset continues to preserve users and settings required by the existing reset flow.
create or replace function public.control_delete_tenant(p_tenant_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_slug text;
  v_owners uuid[];
  v_owner uuid;
  v_counts jsonb;
  v_released integer := 0;
  v_preserved integer := 0;
begin
  select slug into v_slug from public.tenants where id = p_tenant_id for update;
  if v_slug in ('demo-llenapp', 'demo1') then
    raise exception 'La empresa de demostración está protegida' using errcode = 'check_violation';
  end if;

  select array(
    select u.id from auth.users u
    join public.tenant_members m on m.user_id = u.id
    where m.tenant_id = p_tenant_id and m.role = 'owner'
    order by u.id
    for update of u
  ) into v_owners;

  v_counts := private.purge_tenant(p_tenant_id, true);

  foreach v_owner in array v_owners loop
    if exists (select 1 from public.tenant_members where user_id = v_owner)
      or exists (select 1 from private.portal_customer_profiles where user_id = v_owner)
      or exists (select 1 from public.platform_admins where user_id = v_owner)
      or exists (select 1 from private.control_operators where user_id = v_owner)
      or exists (select 1 from storage.objects where owner_id = v_owner::text)
    then
      v_preserved := v_preserved + 1;
      continue;
    end if;

    begin
      delete from auth.users where id = v_owner;
      if found then v_released := v_released + 1; end if;
    exception when foreign_key_violation then
      -- Historical activity in another company can still reference a former owner.
      v_preserved := v_preserved + 1;
    end;
  end loop;

  return v_counts || jsonb_build_object('owner_accounts_released', v_released, 'owner_accounts_preserved', v_preserved);
end;
$$;

create or replace function public.platform_delete_tenant(p_tenant_id uuid, p_confirm_slug text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Solo el administrador de la plataforma' using errcode = 'insufficient_privilege';
  end if;
  perform 1 from public.tenants where id = p_tenant_id and slug = lower(btrim(p_confirm_slug)) for update;
  if not found then
    raise exception 'Escribe la dirección web de la empresa para confirmar' using errcode = 'check_violation';
  end if;
  return public.control_delete_tenant(p_tenant_id);
end;
$$;
