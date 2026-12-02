-- =====================================================================
-- Stage 2: sales made without internet.
--
-- The POS keeps those sales on the device and sends them later through
-- sync_offline_sale(). A sale that already happened (money received,
-- product delivered) must be recorded as it happened:
--   * at the time, exchange rate and prices the cashier actually used,
--   * by the seller whose PIN session was valid at that moment, even if
--     the device was locked again afterwards,
--   * in the shift it belonged to, even if that shift is closed now (its
--     expected amounts are recalculated),
--   * never rejected for missing stock or water (it is only flagged).
-- create_sale() keeps its behavior; both now share private.record_sale().
-- =====================================================================

alter table public.sales add column offline_synced_at timestamptz;

comment on column public.sales.offline_synced_at is
  'Set when the sale was made without internet: created_at is when it was sold, this is when it reached the server.';

-- Offline sales already happened: missing stock/water is only a warning.
create or replace function private.block_on_insufficient(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(current_setting('app.offline_sale', true), '') <> 'on'
     and coalesce(settings #>> '{inventory,on_insufficient}', 'warn') = 'block'
  from public.tenants where id = p_tenant_id;
$$;

-- ---------------------------------------------------------------------
-- Shared writer: validates items and payments, writes the sale.
-- p_offline = true: prices come from the device (what the customer paid),
-- archived products are accepted, and created_at is the time of sale.
-- ---------------------------------------------------------------------
create function private.record_sale(
  p_tenant_id uuid,
  p_sale_id uuid,
  p_seller uuid,
  p_items jsonb,
  p_payments jsonb,
  p_change_usd numeric,
  p_change_ves numeric,
  p_customer_name text,
  p_customer_phone text,
  p_shift uuid,
  p_rate_ves numeric,
  p_rate_date date,
  p_sold_at timestamptz,
  p_offline boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_number bigint;
  v_total_usd numeric(12, 2) := 0;
  v_paid_usd numeric := 0;
  v_excess numeric;
  v_change_total numeric;
  v_loss numeric;
  v_liters_total numeric := 0;
  v_warning boolean := false;
  v_line record;
  v_pay jsonb;
  v_method text;
  v_currency text;
  v_amount numeric;
  v_reference text;
  v_lines jsonb;
  v_pays jsonb := '[]'::jsonb;
  v_liters numeric;
begin
  -- Items -------------------------------------------------------------
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta no tiene productos' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'Demasiadas líneas en una sola venta' using errcode = 'check_violation';
  end if;

  -- Aggregate repeated products, then attach price and recipe (frozen now).
  begin
    select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_lines
    from (
      select q.product_id, q.qty, p.name, y.price,
             round(y.price * q.qty, 2) as line_total, p.stock_mode,
             r.liters_per_unit, r.consumed_at, coalesce(r.apply_loss, false) as apply_loss
      from (
        select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'qty')::numeric) as qty,
               max((e ->> 'unit_price_usd')::numeric) as client_price
        from jsonb_array_elements(p_items) e
        group by 1
      ) q
      left join public.products p
        on p.id = q.product_id and p.tenant_id = p_tenant_id and (p.is_active or p_offline)
      left join public.product_recipes r on r.product_id = p.id
      cross join lateral (
        select case when p_offline then q.client_price else p.price_usd end as price
      ) y
    ) x;
  exception when invalid_text_representation then
    raise exception 'Hay un producto o cantidad inválida' using errcode = 'check_violation';
  end;

  if exists (select 1 from jsonb_to_recordset(v_lines) as l(product_id uuid, qty numeric)
             where l.product_id is null or l.qty is null or l.qty <= 0 or l.qty > 1000
                or l.qty <> round(l.qty, 3)) then
    raise exception 'Las cantidades deben ser mayores que cero' using errcode = 'check_violation';
  end if;

  if exists (select 1 from jsonb_to_recordset(v_lines) as l(name text) where l.name is null) then
    raise exception 'Uno de los productos no existe o está inactivo' using errcode = 'check_violation';
  end if;

  if exists (select 1 from jsonb_to_recordset(v_lines) as l(price numeric)
             where l.price is null or l.price < 0 or l.price >= 100000 or l.price <> round(l.price, 2)) then
    raise exception 'Uno de los precios de la venta no es válido' using errcode = 'check_violation';
  end if;

  select coalesce(sum(l.line_total), 0) into v_total_usd
  from jsonb_to_recordset(v_lines) as l(line_total numeric);

  -- Payments ----------------------------------------------------------
  if jsonb_typeof(p_payments) is distinct from 'array' or jsonb_array_length(p_payments) = 0 then
    if v_total_usd > 0 then
      raise exception 'Falta registrar el pago' using errcode = 'check_violation';
    end if;
  elsif jsonb_array_length(p_payments) > 10 then
    raise exception 'Demasiados pagos en una sola venta' using errcode = 'check_violation';
  end if;

  for v_pay in select * from jsonb_array_elements(
      case when jsonb_typeof(p_payments) = 'array' then p_payments else '[]'::jsonb end) loop
    v_method := v_pay ->> 'method';
    v_reference := nullif(btrim(v_pay ->> 'reference'), '');
    begin
      v_amount := round((v_pay ->> 'amount')::numeric, 2);
    exception when invalid_text_representation then
      raise exception 'Monto de pago inválido' using errcode = 'check_violation';
    end;

    if v_method is null or v_method not in ('card', 'mobile_payment', 'cash_ves', 'cash_usd', 'usdt') then
      raise exception 'Forma de pago no válida' using errcode = 'check_violation';
    end if;
    if v_amount is null or v_amount <= 0 then
      raise exception 'Cada pago debe ser mayor que cero' using errcode = 'check_violation';
    end if;
    if v_method = 'mobile_payment' and (v_reference is null or v_reference !~ '^[0-9]{4,20}$') then
      raise exception 'El pago móvil necesita la referencia (solo números)' using errcode = 'check_violation';
    end if;
    if v_reference is not null and v_reference !~ '^[0-9A-Za-z-]{4,30}$' then
      raise exception 'La referencia no es válida' using errcode = 'check_violation';
    end if;

    v_currency := case when v_method in ('cash_usd', 'usdt') then 'USD' else 'VES' end;
    v_pays := v_pays || jsonb_build_object(
      'method', v_method, 'currency', v_currency, 'amount', v_amount,
      'amount_usd', case when v_currency = 'USD' then v_amount else round(v_amount / p_rate_ves, 4) end,
      'reference', v_reference);
  end loop;

  select coalesce(sum((e ->> 'amount_usd')::numeric), 0) into v_paid_usd
  from jsonb_array_elements(v_pays) e;

  -- Tolerance of 1 cent of a dollar for Bs rounding.
  if v_paid_usd < v_total_usd - 0.01 then
    raise exception 'Falta dinero: pagado % USD de % USD', round(v_paid_usd, 2), v_total_usd
      using errcode = 'check_violation';
  end if;

  if coalesce(p_change_usd, 0) < 0 or coalesce(p_change_ves, 0) < 0 then
    raise exception 'El vuelto no puede ser negativo' using errcode = 'check_violation';
  end if;

  v_excess := greatest(v_paid_usd - v_total_usd, 0);
  v_change_total := round(coalesce(p_change_usd, 0), 2) + round(coalesce(p_change_ves, 0), 2) / p_rate_ves;
  if abs(v_change_total - v_excess) > 0.01 then
    raise exception 'El vuelto no cuadra: deben ser % USD', round(v_excess, 2) using errcode = 'check_violation';
  end if;
  if v_change_total > 0 and not exists (
    select 1 from jsonb_array_elements(v_pays) e where e ->> 'method' in ('cash_ves', 'cash_usd')
  ) then
    raise exception 'Solo hay vuelto cuando se paga en efectivo' using errcode = 'check_violation';
  end if;

  if p_customer_phone is not null and p_customer_phone !~ '^\+?[0-9]{7,15}$' then
    raise exception 'El teléfono del cliente no es válido' using errcode = 'check_violation';
  end if;

  -- Write -------------------------------------------------------------
  v_number := private.next_number(p_tenant_id, 'sale');

  insert into public.sales (id, tenant_id, number, seller_id, recorded_by, customer_name, customer_phone,
    rate_ves, rate_date, total_usd, total_ves, paid_usd, change_usd, change_ves, shift_id,
    created_at, offline_synced_at)
  values (p_sale_id, p_tenant_id, v_number, p_seller, auth.uid(),
    nullif(left(btrim(p_customer_name), 80), ''), p_customer_phone,
    p_rate_ves, p_rate_date, v_total_usd, round(v_total_usd * p_rate_ves, 2),
    round(v_paid_usd, 2), round(coalesce(p_change_usd, 0), 2), round(coalesce(p_change_ves, 0), 2), p_shift,
    p_sold_at, case when p_offline then now() end);

  v_loss := private.refill_loss_pct(p_tenant_id);

  for v_line in
    select * from jsonb_to_recordset(v_lines) as l(
      product_id uuid, qty numeric, name text, price numeric, line_total numeric,
      stock_mode text, liters_per_unit numeric, consumed_at text, apply_loss boolean)
    order by l.name
  loop
    v_liters := 0;
    if v_line.liters_per_unit is not null and v_line.consumed_at = 'sale' then
      v_liters := v_line.liters_per_unit * v_line.qty
                  * (1 + case when v_line.apply_loss then v_loss / 100 else 0 end);
      v_liters_total := v_liters_total + v_liters;
    end if;

    insert into public.sale_items (sale_id, tenant_id, product_id, product_name, qty,
      unit_price_usd, line_total_usd, liters)
    values (p_sale_id, p_tenant_id, v_line.product_id, v_line.name, v_line.qty,
      v_line.price, v_line.line_total, round(v_liters, 3));

    if v_line.stock_mode = 'units' then
      v_warning := private.move_stock(p_tenant_id, v_line.product_id, -v_line.qty, 'sale',
        p_sale_id, null, null) or v_warning;
    end if;
  end loop;

  v_warning := private.take_filtered_water(p_tenant_id, v_liters_total, 'sale', p_sale_id, null) or v_warning;

  if v_warning then
    update public.sales set stock_warning = true where id = p_sale_id;
  end if;

  insert into public.sale_payments (sale_id, tenant_id, method, currency, amount, amount_usd, reference, verification)
  select p_sale_id, p_tenant_id, e.val ->> 'method', e.val ->> 'currency',
         (e.val ->> 'amount')::numeric, (e.val ->> 'amount_usd')::numeric, e.val ->> 'reference',
         case when e.val ->> 'method' = 'mobile_payment' then 'pending' else 'not_required' end
  from jsonb_array_elements(v_pays) with ordinality as e(val, n)
  order by e.n;

  return jsonb_build_object(
    'sale_id', p_sale_id, 'number', v_number,
    'total_usd', v_total_usd, 'total_ves', round(v_total_usd * p_rate_ves, 2),
    'stock_warning', v_warning, 'signature', private.note_signature(p_sale_id),
    'duplicate', false);
end;
$$;

-- Answer for a sale that already exists (retries never duplicate a sale).
create function private.existing_sale_result(p_tenant_id uuid, p_sale_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('sale_id', s.id, 'number', s.number,
    'total_usd', s.total_usd, 'total_ves', s.total_ves,
    'stock_warning', s.stock_warning, 'signature', private.note_signature(s.id),
    'duplicate', true)
  from public.sales s
  where s.id = p_sale_id and s.tenant_id = p_tenant_id;
$$;

-- ---------------------------------------------------------------------
-- create_sale: same contract as before, now on the shared writer.
-- ---------------------------------------------------------------------
create or replace function public.create_sale(
  p_tenant_id uuid,
  p_sale_id uuid,
  p_items jsonb,
  p_payments jsonb,
  p_change_usd numeric default 0,
  p_change_ves numeric default 0,
  p_pos_token text default null,
  p_customer_name text default null,
  p_customer_phone text default null,
  p_register_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seller uuid;
  v_existing jsonb;
  v_shift uuid;
  v_rate record;
begin
  v_seller := private.resolve_seller(p_tenant_id, p_pos_token);

  -- Idempotency: the same sale sent twice returns the first result.
  v_existing := private.existing_sale_result(p_tenant_id, p_sale_id);
  if v_existing is not null then
    return v_existing;
  end if;

  if p_sale_id is null then
    raise exception 'Falta el identificador de la venta' using errcode = 'check_violation';
  end if;

  -- Every sale belongs to the open shift of its register (when 'cash' is on).
  v_shift := private.require_open_shift(p_tenant_id, p_register_id);

  select * into v_rate from private.current_rate(p_tenant_id);
  if v_rate.rate_ves is null then
    raise exception 'No hay tasa del día. Pide al dueño que la cargue.' using errcode = 'check_violation';
  end if;

  return private.record_sale(p_tenant_id, p_sale_id, v_seller, p_items, p_payments,
    p_change_usd, p_change_ves, p_customer_name, p_customer_phone, v_shift,
    v_rate.rate_ves, v_rate.rate_date, now(), false);
end;
$$;

-- ---------------------------------------------------------------------
-- sync_offline_sale: a sale the POS made without internet.
--
-- p_items    : [{"product_id": uuid, "qty": number, "unit_price_usd": number}]
-- p_sold_at  : device time of the sale (accepted from 7 days ago up to now + 10 min)
-- p_rate_*   : the rate the cashier used; it must be a rate this company really had
-- p_pos_token: the PIN session in use when the sale was made (it may be locked now)
-- p_shift_id : the shift the device had open (required when 'cash' is on)
-- ---------------------------------------------------------------------
create function public.sync_offline_sale(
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
    where s.id = p_shift_id and s.tenant_id = p_tenant_id and s.register_id = p_register_id;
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

-- ---------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------
revoke all on function
  private.record_sale(uuid, uuid, uuid, jsonb, jsonb, numeric, numeric, text, text, uuid, numeric, date, timestamptz, boolean),
  private.existing_sale_result(uuid, uuid)
from public, anon, authenticated;

revoke all on function
  public.sync_offline_sale(uuid, uuid, timestamptz, jsonb, jsonb, numeric, numeric, numeric, date, text, text, text, uuid, uuid)
from public, anon;
grant execute on function
  public.sync_offline_sale(uuid, uuid, timestamptz, jsonb, jsonb, numeric, numeric, numeric, date, text, text, text, uuid, uuid)
to authenticated;
