-- Serialize PIN attempts per shared POS device.
--
-- The old count-then-insert flow allowed concurrent requests to observe the
-- same failure count and all pass the threshold. Locking the authenticated
-- station membership row makes each device's check + attempt insert atomic.
-- This is database-side protection and works across Edge/Postgres instances.

create or replace function public.pos_unlock(p_tenant_id uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_failures integer;
  v_seller record;
  v_token text;
  v_device_user uuid;
  v_expires timestamptz := now() + interval '12 hours';
begin
  -- This row is the per-device mutex. Every unlock request from the same
  -- authenticated station waits here, then sees the previous committed count.
  select m.user_id into v_device_user
  from public.tenant_members m
  where m.tenant_id = p_tenant_id
    and m.user_id = auth.uid()
    and m.is_active
  for update;

  if v_device_user is null then
    raise exception 'No perteneces a esta empresa' using errcode = 'insufficient_privilege';
  end if;
  if not private.module_enabled(p_tenant_id, 'pos') then
    raise exception 'El módulo de punto de venta no está activo' using errcode = 'insufficient_privilege';
  end if;

  -- Attempts are operational security data, not permanent audit history.
  -- Opportunistic pruning prevents unbounded growth while retaining enough
  -- history for the five-minute lockout window.
  delete from private.pin_attempts
  where tenant_id = p_tenant_id
    and device_user_id = auth.uid()
    and created_at < now() - interval '1 day';

  select count(*) into v_failures
  from private.pin_attempts
  where tenant_id = p_tenant_id and device_user_id = auth.uid()
    and not success and created_at > now() - interval '5 minutes';

  if v_failures >= 5 then
    return jsonb_build_object('ok', false, 'error', 'locked',
      'message', 'Demasiados intentos. Espera 5 minutos.');
  end if;

  select m.user_id, coalesce(nullif(p.full_name, ''), 'Vendedor') as full_name, m.role
  into v_seller
  from public.tenant_members m
  left join public.profiles p on p.id = m.user_id
  where m.tenant_id = p_tenant_id and m.is_active and m.role <> 'station'
    and m.pin_hash is not null
    and p_pin ~ '^[0-9]{4}$'
    and m.pin_hash = extensions.crypt(p_pin, m.pin_hash)
  limit 1;

  insert into private.pin_attempts (tenant_id, device_user_id, success)
  values (p_tenant_id, auth.uid(), v_seller.user_id is not null);

  if v_seller.user_id is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_pin',
      'message', 'PIN incorrecto', 'remaining', greatest(0, 4 - v_failures));
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.pos_sessions (token_hash, tenant_id, seller_id, device_user_id, expires_at)
  values (extensions.digest(v_token, 'sha256'), p_tenant_id, v_seller.user_id, auth.uid(), v_expires);

  return jsonb_build_object(
    'ok', true, 'token', v_token, 'expires_at', v_expires,
    'seller_id', v_seller.user_id, 'seller_name', v_seller.full_name, 'role', v_seller.role);
end;
$$;
