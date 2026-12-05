-- Serialize queued sales with blind close and other queued sales on the original shift.
-- Keep accepting sales from already closed shifts so existing queues can drain.
create or replace function public.sync_offline_sale(
  p_tenant_id uuid,
  p_sale_id uuid,
  p_sold_at timestamptz,
  p_items jsonb,
  p_payments jsonb,
  p_change_usd numeric,
  p_change_ves numeric,
  p_rate_ves numeric,
  p_rate_date date,
  p_pos_token text default null,
  p_customer_name text default null,
  p_customer_phone text default null,
  p_register_id uuid default null,
  p_shift_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := private.member_role(p_tenant_id, auth.uid());
  v_seller uuid;
  v_existing jsonb;
  v_sold_day date;
  v_rate numeric := round(p_rate_ves, 4);
  v_shift_id uuid;
  v_shift_status text;
  v_shift_opened timestamptz;
  v_exp record;
  v_result jsonb;
begin
  if v_role is null then
    raise exception 'No perteneces a esta empresa' using errcode = 'insufficient_privilege';
  end if;
  if not private.module_enabled(p_tenant_id, 'pos') then
    raise exception 'El módulo de punto de venta no está activo' using errcode = 'insufficient_privilege';
  end if;
  if p_sale_id is null then
    raise exception 'Falta el identificador de la venta' using errcode = 'check_violation';
  end if;

  v_existing := private.existing_sale_result(p_tenant_id, p_sale_id);
  if v_existing is not null then
    return v_existing;
  end if;

  if p_sold_at is null or p_sold_at > now() + interval '10 minutes' or p_sold_at < now() - interval '7 days' then
    raise exception 'La hora de esta venta no es válida. Revisa la fecha y hora del equipo.'
      using errcode = 'check_violation';
  end if;

  -- Seller: the PIN session that was valid when the sale was made.
  if p_pos_token is null then
    if v_role = 'station' then
      raise exception 'Esta venta no tiene el PIN del vendedor' using errcode = 'insufficient_privilege';
    end if;
    v_seller := auth.uid();
  else
    select s.seller_id into v_seller
    from private.pos_sessions s
    where s.token_hash = extensions.digest(p_pos_token, 'sha256')
      and s.tenant_id = p_tenant_id
      and s.device_user_id = auth.uid()
      and p_sold_at >= s.created_at - interval '10 minutes'
      and p_sold_at <= s.expires_at + interval '10 minutes'
      and (s.revoked_at is null or p_sold_at <= s.revoked_at + interval '10 minutes');
    if v_seller is null then
      raise exception 'La sesión del vendedor de esta venta no es válida' using errcode = 'insufficient_privilege';
    end if;
  end if;

  -- Rate: one this company really had for that day (current or replaced).
  select (p_sold_at at time zone t.timezone)::date into v_sold_day from public.tenants t where t.id = p_tenant_id;
  if v_rate is null or p_rate_date is null or p_rate_date > v_sold_day or p_rate_date < v_sold_day - 10
     or not (
       exists (select 1 from public.exchange_rates r
               where r.tenant_id = p_tenant_id and r.rate_date = p_rate_date and r.rate_ves = v_rate)
       or exists (select 1 from public.audit_log a
                  where a.tenant_id = p_tenant_id and a.table_name = 'exchange_rates'
                    and ((a.old_data ->> 'rate_date')::date = p_rate_date and (a.old_data ->> 'rate_ves')::numeric = v_rate
                      or (a.new_data ->> 'rate_date')::date = p_rate_date and (a.new_data ->> 'rate_ves')::numeric = v_rate))
     ) then
    raise exception 'La tasa usada en esta venta no coincide con ninguna tasa registrada'
      using errcode = 'check_violation';
  end if;

  -- Shift: the one the device had open, even if it was closed afterwards.
  if private.module_enabled(p_tenant_id, 'cash') then
    select s.id, s.status, s.opened_at into v_shift_id, v_shift_status, v_shift_opened
    from public.cash_shifts s
    where s.id = p_shift_id and s.tenant_id = p_tenant_id and s.register_id = p_register_id
    for update of s;
    if v_shift_id is null then
      raise exception 'No se encontró el turno de caja de esta venta' using errcode = 'check_violation';
    end if;
    if p_sold_at < v_shift_opened - interval '10 minutes' then
      raise exception 'La venta es anterior a la apertura del turno' using errcode = 'check_violation';
    end if;
  end if;

  perform set_config('app.offline_sale', 'on', true);
  v_result := private.record_sale(p_tenant_id, p_sale_id, v_seller, p_items, p_payments,
    p_change_usd, p_change_ves, p_customer_name, p_customer_phone, v_shift_id,
    v_rate, p_rate_date, p_sold_at, true);
  perform set_config('app.offline_sale', 'off', true);

  -- A late sale changes what a closed shift should have had.
  if v_shift_status = 'closed' then
    select * into v_exp from private.shift_expected(v_shift_id);
    update public.cash_shifts set
      expected_cash_usd = round(v_exp.cash_usd, 2), expected_cash_ves = round(v_exp.cash_ves, 2),
      expected_card_ves = round(v_exp.card_ves, 2), expected_mobile_ves = round(v_exp.mobile_ves, 2),
      expected_usdt = round(v_exp.usdt, 2), sales_count = v_exp.sales_count
    where id = v_shift_id;
  end if;

  return v_result;
end;
$$;

