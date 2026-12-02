-- =====================================================================
-- Rounded change in bolívares.
--
-- Cashiers cannot hand out Bs 98,78 exactly: they give Bs 100 (or Bs 95
-- when the customer agrees). The sale now accepts change that differs
-- from what was owed by up to 0,50 USD and keeps that difference, in Bs,
-- in sales.change_rounding_ves (positive = the plant gave more). The
-- shift's expected cash already uses the change actually handed out.
-- =====================================================================

alter table public.sales
  add column change_rounding_ves numeric(14, 2) not null default 0;

comment on column public.sales.change_rounding_ves is
  'Change handed out minus change owed, in Bs at the sale rate (positive = the plant gave more). At most 0.50 USD either way.';

create or replace function private.record_sale(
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
  v_rounding numeric := 0;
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
  -- Rounded change: up to 0.50 USD away from what is owed, and only when
  -- something was owed (a sale paid exactly gives no change).
  if abs(v_change_total - v_excess) > 0.50
     or (v_change_total > 0.01 and v_excess <= 0.005) then
    raise exception 'El vuelto no cuadra: deben ser % USD', round(v_excess, 2) using errcode = 'check_violation';
  end if;
  -- The difference in Bs, computed without dividing by the rate so that an
  -- exact change records exactly zero.
  select round(coalesce(p_change_usd, 0), 2) * p_rate_ves + round(coalesce(p_change_ves, 0), 2)
         - greatest(coalesce(sum(case when e ->> 'currency' = 'USD'
                                      then (e ->> 'amount')::numeric * p_rate_ves
                                      else (e ->> 'amount')::numeric end), 0)
                    - v_total_usd * p_rate_ves, 0)
    into v_rounding
  from jsonb_array_elements(v_pays) e;
  v_rounding := case when abs(v_rounding) > 0.01 then round(v_rounding, 2) else 0 end;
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
    created_at, offline_synced_at, change_rounding_ves)
  values (p_sale_id, p_tenant_id, v_number, p_seller, auth.uid(),
    nullif(left(btrim(p_customer_name), 80), ''), p_customer_phone,
    p_rate_ves, p_rate_date, v_total_usd, round(v_total_usd * p_rate_ves, 2),
    round(v_paid_usd, 2), round(coalesce(p_change_usd, 0), 2), round(coalesce(p_change_ves, 0), 2), p_shift,
    p_sold_at, case when p_offline then now() end, v_rounding);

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
