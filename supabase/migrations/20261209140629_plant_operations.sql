-- Price and fulfillment are recorded per line. A missing alternate price uses the plant price.
alter table public.products
  add column delivery_price_usd numeric(12,2) check (delivery_price_usd >= 0 and delivery_price_usd < 100000),
  add column wholesale_price_usd numeric(12,2) check (wholesale_price_usd >= 0 and wholesale_price_usd < 100000);
grant insert (delivery_price_usd, wholesale_price_usd), update (delivery_price_usd, wholesale_price_usd)
  on public.products to authenticated;
alter table public.sale_items
  add column price_mode text not null default 'plant' check (price_mode in ('plant', 'delivery', 'wholesale')),
  add column fulfillment text not null default 'pickup' check (fulfillment in ('pickup', 'delivery'));
alter table public.order_items
  add column fulfillment text not null default 'delivery' check (fulfillment in ('pickup', 'delivery')),
  add column price_mode text not null default 'plant' check (price_mode in ('plant', 'delivery', 'wholesale'));
alter table public.customers
  add column identity_document text check (identity_document ~ '^[VE][1-9][0-9]{5,8}$');
create unique index customers_tenant_identity_document_key on public.customers (tenant_id, identity_document)
where identity_document is not null;

create function private.product_price(p public.products, p_mode text) returns numeric
language sql immutable set search_path = ''
as $$
  select case p_mode
    when 'plant' then p.price_usd
    when 'delivery' then coalesce(p.delivery_price_usd, p.price_usd)
    when 'wholesale' then coalesce(p.wholesale_price_usd, p.price_usd)
  end;
$$;
revoke all on function private.product_price(public.products, text) from public, anon, authenticated;


create or replace function private.write_plant_sale(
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
  p_use_order_snapshot boolean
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
  -- Only deliver_order passes true; the prices in that call come from immutable order lines.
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
      select q.product_id, q.qty, p.name, y.price, q.price_mode, q.fulfillment,
             round(y.price * q.qty, 2) as line_total, p.stock_mode,
             r.liters_per_unit, r.consumed_at, coalesce(r.apply_loss, false) as apply_loss
      from (
        select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'qty')::numeric) as qty,
               case when p_use_order_snapshot then (e ->> 'unit_price_usd')::numeric end as client_price,
               coalesce(e ->> 'price_mode', 'plant') as price_mode,
               coalesce(e ->> 'fulfillment', 'pickup') as fulfillment
        from jsonb_array_elements(p_items) e
        group by 1, 3, 4, 5
      ) q
      left join public.products p
        on p.id = q.product_id and p.tenant_id = p_tenant_id and (p.is_active or p_use_order_snapshot)
      left join public.product_recipes r on r.product_id = p.id
      cross join lateral (
        select case when p_use_order_snapshot then q.client_price else private.product_price(p, q.price_mode) end as price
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

  if exists (
    select 1 from jsonb_to_recordset(v_lines) as l(product_id uuid, qty numeric)
    group by l.product_id having sum(l.qty) > 1000
  ) then
    raise exception 'Demasiadas unidades de un producto' using errcode = 'check_violation';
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
    created_at, change_rounding_ves)
  values (p_sale_id, p_tenant_id, v_number, p_seller, auth.uid(),
    nullif(left(btrim(p_customer_name), 80), ''), p_customer_phone,
    p_rate_ves, p_rate_date, v_total_usd, round(v_total_usd * p_rate_ves, 2),
    round(v_paid_usd, 2), round(coalesce(p_change_usd, 0), 2), round(coalesce(p_change_ves, 0), 2), p_shift,
    p_sold_at, v_rounding);

  v_loss := private.refill_loss_pct(p_tenant_id);

  for v_line in
    select * from jsonb_to_recordset(v_lines) as l(
      product_id uuid, qty numeric, name text, price numeric, line_total numeric,
      stock_mode text, liters_per_unit numeric, consumed_at text, apply_loss boolean, price_mode text, fulfillment text)
    order by l.product_id, l.price_mode
  loop
    v_liters := 0;
    if v_line.liters_per_unit is not null and v_line.consumed_at = 'sale' then
      v_liters := v_line.liters_per_unit * v_line.qty
                  * (1 + case when v_line.apply_loss then v_loss / 100 else 0 end);
      v_liters_total := v_liters_total + v_liters;
    end if;

    insert into public.sale_items (sale_id, tenant_id, product_id, product_name, qty,
      unit_price_usd, line_total_usd, liters, price_mode, fulfillment)
    values (p_sale_id, p_tenant_id, v_line.product_id, v_line.name, v_line.qty,
      v_line.price, v_line.line_total, round(v_liters, 3), v_line.price_mode, v_line.fulfillment);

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
revoke all on function private.write_plant_sale(uuid, uuid, uuid, jsonb, jsonb, numeric, numeric,
  text, text, uuid, numeric, date, timestamptz, boolean) from public, anon, authenticated;


create or replace function private.insert_order(
  p_tenant_id uuid,
  p_channel text,
  p_phone text,
  p_name text,
  p_address text,
  p_zone_id uuid,
  p_slot_id uuid,
  p_delivery_date date,
  p_items jsonb,
  p_payment_hint text,
  p_notes text,
  p_web_only boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := private.normalize_phone(p_phone);
  v_name text := btrim(coalesce(p_name, ''));
  v_address text := btrim(coalesce(p_address, ''));
  v_today date := private.tenant_today(p_tenant_id);
  v_has_slots boolean;
  v_customer uuid;
  v_order uuid;
  v_lines jsonb;
  v_total numeric;
begin
  if v_phone is null then
    raise exception 'Escribe un número de celular válido, por ejemplo 0412 123 4567' using errcode = 'check_violation';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    raise exception 'Escribe tu nombre' using errcode = 'check_violation';
  end if;
  if char_length(v_address) < 5 or char_length(v_address) > 300 then
    raise exception 'Escribe la dirección completa (mínimo 5 letras)' using errcode = 'check_violation';
  end if;
  if p_delivery_date is null or p_delivery_date < v_today or p_delivery_date > v_today + 7 then
    raise exception 'La fecha de entrega debe ser entre hoy y los próximos 7 días' using errcode = 'check_violation';
  end if;
  if p_zone_id is not null and not exists (
    select 1 from public.delivery_zones where id = p_zone_id and tenant_id = p_tenant_id and is_active) then
    raise exception 'Elige una zona válida' using errcode = 'check_violation';
  end if;

  select exists (select 1 from public.delivery_slots where tenant_id = p_tenant_id and is_active) into v_has_slots;
  if v_has_slots then
    if p_slot_id is null or not exists (
      select 1 from public.delivery_slots where id = p_slot_id and tenant_id = p_tenant_id and is_active) then
      raise exception 'Elige el turno de entrega' using errcode = 'check_violation';
    end if;
  elsif p_slot_id is not null and not exists (
    select 1 from public.delivery_slots where id = p_slot_id and tenant_id = p_tenant_id) then
    raise exception 'Turno no válido' using errcode = 'check_violation';
  end if;

  if p_payment_hint is not null and p_payment_hint not in ('card', 'mobile_payment', 'cash_ves', 'cash_usd', 'usdt') then
    raise exception 'Forma de pago no válida' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 20 then
    raise exception 'Elige al menos un producto' using errcode = 'check_violation';
  end if;

  begin
    select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_lines
    from (
      select q.product_id, q.qty, p.name, private.product_price(p, q.price_mode) as price_usd, q.fulfillment, q.price_mode
      from (
        select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'qty')::numeric) as qty,
               case when p_web_only then 'delivery' else coalesce(e ->> 'fulfillment', 'delivery') end as fulfillment,
               case when p_web_only then 'delivery' else coalesce(e ->> 'price_mode',
                 case when e ->> 'fulfillment' = 'pickup' then 'plant' else 'delivery' end) end as price_mode
        from jsonb_array_elements(p_items) e group by 1, 3, 4
      ) q
      left join public.products p
        on p.id = q.product_id and p.tenant_id = p_tenant_id and p.is_active
       and (p.web_enabled or not p_web_only)
    ) x;
  exception when invalid_text_representation then
    raise exception 'Hay un producto o cantidad inválida' using errcode = 'check_violation';
  end;

  if exists (select 1 from jsonb_to_recordset(v_lines) as l(name text, qty numeric, price_usd numeric, fulfillment text)
             where l.name is null or l.price_usd is null or l.fulfillment not in ('pickup', 'delivery') or l.qty is null or l.qty < 1 or l.qty > 50 or l.qty <> trunc(l.qty)) then
    raise exception 'Revisa los productos y cantidades (de 1 a 50)' using errcode = 'check_violation';
  end if;

  if not exists (select 1 from jsonb_to_recordset(v_lines) as l(fulfillment text) where l.fulfillment = 'delivery') then
    raise exception 'El pedido necesita al menos un producto para despachar' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(v_lines) as l(product_id uuid, qty numeric)
    group by l.product_id having sum(l.qty) > 50
  ) then
    raise exception 'Revisa las cantidades (hasta 50 por producto)' using errcode = 'check_violation';
  end if;

  select coalesce(sum(round(l.price_usd * l.qty, 2)), 0) into v_total
  from jsonb_to_recordset(v_lines) as l(price_usd numeric, qty numeric);

  insert into public.customers (tenant_id, phone, name, address, zone_id, is_active)
  values (p_tenant_id, v_phone, v_name, v_address, p_zone_id, true)
  on conflict (tenant_id, phone) do update set is_active = true;
  select id into v_customer from public.customers where tenant_id = p_tenant_id and phone = v_phone;

  insert into public.orders (tenant_id, number, channel, customer_id, contact_name, phone, address,
    zone_id, slot_id, delivery_date, payment_hint, notes, total_usd, created_by)
  values (p_tenant_id, private.next_number(p_tenant_id, 'order'), p_channel, v_customer, v_name, v_phone,
    v_address, p_zone_id, p_slot_id, p_delivery_date, p_payment_hint,
    nullif(left(btrim(p_notes), 300), ''), v_total, auth.uid())
  returning id into v_order;

  insert into public.order_items (order_id, tenant_id, product_id, product_name, qty, unit_price_usd, fulfillment, price_mode)
  select v_order, p_tenant_id, l.product_id, l.name, l.qty::int, l.price_usd, l.fulfillment, l.price_mode
  from jsonb_to_recordset(v_lines) as l(product_id uuid, name text, qty numeric, price_usd numeric, fulfillment text, price_mode text);

  return v_order;
end;
$$;

create or replace function public.get_web_catalog(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', t.name, 'phone', t.phone, 'today', private.tenant_today(t.id),
    'rate_ves', (select r.rate_ves from private.current_rate(t.id) r),
    'payments', coalesce(t.settings -> 'payments', '{}'::jsonb),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price_usd', private.product_price(p, 'delivery'))
                       order by p.sort_order, p.name)
      from public.products p where p.tenant_id = t.id and p.is_active and p.web_enabled), '[]'::jsonb),
    'zones', coalesce((
      select jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name) order by z.sort_order, z.name)
      from public.delivery_zones z where z.tenant_id = t.id and z.is_active), '[]'::jsonb),
    'slots', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.sort_order, s.name)
      from public.delivery_slots s where s.tenant_id = t.id and s.is_active), '[]'::jsonb))
  from public.tenants t
  where t.slug = lower(btrim(p_slug)) and t.is_active
    and private.module_enabled(t.id, 'web_orders');
$$;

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
  v_result jsonb;
  v_delivery jsonb;
  v_delivery_items jsonb;
  v_order uuid;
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

  if jsonb_typeof(p_items) = 'array' then
    v_delivery := p_items -> 0 -> 'dispatch_details';
    select jsonb_agg(e || '{"fulfillment":"delivery"}'::jsonb)
    into v_delivery_items
    from jsonb_array_elements(p_items) e
    where e ->> 'fulfillment' = 'delivery';
  end if;
  if v_delivery_items is not null then
    if v_delivery is null or not private.module_enabled(p_tenant_id, 'delivery') then
      raise exception 'Completa los datos del despacho' using errcode = 'check_violation';
    end if;
    perform p.id from public.products p
    where p.tenant_id = p_tenant_id and p.id in (
      select (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e
    ) order by p.id for no key update;
  end if;

  v_result := private.write_plant_sale(p_tenant_id, p_sale_id, v_seller, p_items, p_payments,
    p_change_usd, p_change_ves, p_customer_name, p_customer_phone, v_shift,
    v_rate.rate_ves, v_rate.rate_date, now(), false);
  if v_delivery_items is not null then
    v_order := private.insert_order(p_tenant_id, 'staff', p_customer_phone, p_customer_name,
      v_delivery ->> 'address', nullif(v_delivery ->> 'zone_id', '')::uuid,
      nullif(v_delivery ->> 'slot_id', '')::uuid, private.tenant_today(p_tenant_id),
      v_delivery_items, null, v_delivery ->> 'notes', false);
    update public.orders set sale_id = p_sale_id where id = v_order;
  end if;
  return v_result;
end;
$$;

create or replace function public.deliver_order(
  p_order_id uuid,
  p_payments jsonb,
  p_change_usd numeric,
  p_change_ves numeric,
  p_register_id uuid,
  p_bottles_delivered integer,
  p_bottles_collected integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_items jsonb;
  v_sale jsonb;
  v_seller uuid;
  v_shift uuid;
  v_rate record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'El pedido no existe' using errcode = 'foreign_key_violation';
  end if;
  if not (private.has_role(v_order.tenant_id, array['owner', 'admin']::public.app_role[])
          or (v_order.driver_id = auth.uid() and private.is_dispatcher(v_order.tenant_id, auth.uid()))) then
    raise exception 'Este pedido no está asignado a ti' using errcode = 'insufficient_privilege';
  end if;
  if v_order.status = 'delivered' then
    return private.existing_sale_result(v_order.tenant_id, v_order.sale_id);
  end if;
  if v_order.status = 'cancelled' then
    raise exception 'Este pedido fue cancelado' using errcode = 'check_violation';
  end if;
  if coalesce(p_bottles_delivered, -1) < 0 or coalesce(p_bottles_collected, -1) < 0
     or p_bottles_delivered > 100 or p_bottles_collected > 100 then
    raise exception 'Escribe los botellones entregados y recogidos (0 si no hubo)' using errcode = 'check_violation';
  end if;

  if v_order.sale_id is not null then
    v_sale := private.existing_sale_result(v_order.tenant_id, v_order.sale_id);
    if not exists (select 1 from public.sales where id = v_order.sale_id and status = 'completed') then
      raise exception 'La venta de este despacho fue anulada' using errcode = 'check_violation';
    end if;
  else
  select jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty, 'unit_price_usd', unit_price_usd, 'price_mode', price_mode, 'fulfillment', fulfillment) order by id) into v_items
  from public.order_items where order_id = p_order_id;

  -- The sale id is the order id: a retried delivery never creates two sales.
  v_seller := private.resolve_seller(v_order.tenant_id, null);
  v_sale := private.existing_sale_result(v_order.tenant_id, v_order.id);
  if v_sale is not null then
    raise exception 'Ya existe una venta con este identificador' using errcode = 'unique_violation';
  end if;
  v_shift := private.require_open_shift(v_order.tenant_id, p_register_id);
  select * into v_rate from private.current_rate(v_order.tenant_id);
  if v_rate.rate_ves is null then
    raise exception 'No hay tasa del día. Pide al dueño que la cargue.' using errcode = 'check_violation';
  end if;
  v_sale := private.write_plant_sale(v_order.tenant_id, v_order.id, v_seller, v_items, p_payments,
    coalesce(p_change_usd, 0), coalesce(p_change_ves, 0), v_order.contact_name, v_order.phone, v_shift,
    v_rate.rate_ves, v_rate.rate_date, now(), true);

  -- Paid in advance: payments that match an accepted report are verified.
  update public.sale_payments sp set
    verification = 'verified', verified_by = r.reviewed_by, verified_at = r.reviewed_at
  from public.order_payment_reports r
  where sp.sale_id = v_order.id and r.order_id = v_order.id and r.status = 'accepted'
    and sp.method = r.method and sp.reference is not distinct from r.reference
    and sp.verification = 'pending';

  end if;

  update public.orders set
    status = 'delivered', delivered_at = now(), sale_id = coalesce(v_order.sale_id, v_order.id),
    driver_id = coalesce(driver_id, auth.uid()),
    dispatched_at = coalesce(dispatched_at, now()), confirmed_at = coalesce(confirmed_at, now()),
    bottles_delivered = p_bottles_delivered, bottles_collected = p_bottles_collected
  where id = p_order_id;

  update public.customers set
    bottles_held = greatest(bottles_held + p_bottles_delivered - p_bottles_collected, 0),
    orders_count = orders_count + 1,
    last_order_at = now()
  where id = v_order.customer_id;

  return v_sale;
end;
$$;

drop function private.record_sale(uuid, uuid, uuid, jsonb, jsonb, numeric, numeric,
  text, text, uuid, numeric, date, timestamptz, boolean);

create or replace function private.block_on_insufficient(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(settings #>> '{inventory,on_insufficient}', 'warn') = 'block'
  from public.tenants where id = p_tenant_id;
$$;

create or replace function private.order_payment_status(p_order_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (
      select 1 from public.orders o join public.sales s on s.id = o.sale_id
      where o.id = p_order_id and s.status = 'completed'
    ) then 'paid'
    when exists (select 1 from public.order_payment_reports where order_id = p_order_id and status = 'accepted') then 'paid'
    when exists (select 1 from public.order_payment_reports where order_id = p_order_id and status = 'pending') then 'reported'
    else 'unpaid'
  end;
$$;

create or replace function public.submit_payment_report(
  p_order_id uuid,
  p_signature text,
  p_method text,
  p_amount numeric,
  p_reference text,
  p_proof_path text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_id bigint;
begin
  select * into v_order from public.orders where id = p_order_id;
  if v_order.id is null or private.order_signature(p_order_id) is distinct from p_signature then
    raise exception 'Enlace de pedido no válido' using errcode = 'insufficient_privilege';
  end if;
  if v_order.sale_id is not null then
    raise exception 'Este pedido ya tiene un cobro registrado' using errcode = 'check_violation';
  end if;
  if v_order.status in ('delivered', 'cancelled') then
    raise exception 'Este pedido ya está cerrado' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.order_payment_reports where order_id = p_order_id) >= 5 then
    raise exception 'Ya reportaste varios pagos para este pedido. Escríbenos por WhatsApp.' using errcode = 'check_violation';
  end if;
  if p_method not in ('mobile_payment', 'usdt') then
    raise exception 'Solo se reportan pagos móviles o USDT' using errcode = 'check_violation';
  end if;
  if p_proof_path is not null and p_proof_path !~ ('^' || v_order.tenant_id::text || '/' || p_order_id::text || '/') then
    raise exception 'Archivo no válido' using errcode = 'check_violation';
  end if;

  insert into public.order_payment_reports (tenant_id, order_id, method, amount, currency, reference, proof_path)
  values (v_order.tenant_id, p_order_id, p_method, round(p_amount, 2),
          case when p_method = 'usdt' then 'USD' else 'VES' end,
          nullif(regexp_replace(coalesce(p_reference, ''), '\s', '', 'g'), ''), p_proof_path)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function private.note_json(p_sale_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'number', s.number,
    'status', s.status,
    'created_at', s.created_at,
    'timezone', t.timezone,
    'company', jsonb_build_object(
      'name', t.name, 'legal_name', t.legal_name, 'tax_id', t.tax_id,
      'phone', t.phone, 'address', t.address),
    'seller', split_part(coalesce(nullif(p.full_name, ''), 'Vendedor'), ' ', 1),
    'customer_name', s.customer_name,
    'rate_ves', s.rate_ves,
    'rate_date', s.rate_date,
    'total_usd', s.total_usd,
    'total_ves', s.total_ves,
    'paid_usd', s.paid_usd,
    'change_usd', s.change_usd,
    'change_ves', s.change_ves,
    'voided_at', s.voided_at,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', i.product_name, 'qty', i.qty,
        'unit_price_usd', i.unit_price_usd, 'line_total_usd', i.line_total_usd,
        'price_mode', i.price_mode, 'fulfillment', i.fulfillment
      ) order by i.id), '[]'::jsonb)
      from public.sale_items i where i.sale_id = s.id),
    'payments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'method', sp.method, 'currency', sp.currency, 'amount', sp.amount
      ) order by sp.id), '[]'::jsonb)
      from public.sale_payments sp where sp.sale_id = s.id)
  )
  from public.sales s
  join public.tenants t on t.id = s.tenant_id
  left join public.profiles p on p.id = s.seller_id
  where s.id = p_sale_id;
$$;

-- Document writes use the same owner/admin and tenant checks as the customer card.
grant update (identity_document) on public.customers to authenticated;

create function public.save_customer_document(
  p_customer_id uuid, p_document text
) returns void language plpgsql security invoker set search_path = ''
as $$
declare
  v_doc text := nullif(regexp_replace(upper(coalesce(p_document, '')), '[ .-]', '', 'g'), '');
begin
  if v_doc ~ '^[0-9]+$' then v_doc := 'V' || v_doc; end if;
  update public.customers set identity_document = v_doc where id = p_customer_id;
  if not found then
    raise exception 'No puedes editar este cliente' using errcode = 'insufficient_privilege';
  end if;
end;
$$;
revoke all on function public.save_customer_document(uuid, text) from public, anon;
grant execute on function public.save_customer_document(uuid, text) to authenticated;


-- Audited corrections to an open shift. Either side can be omitted for an income or expense.
create table public.cash_adjustments (
  id uuid primary key,
  tenant_id uuid not null references public.tenants(id),
  shift_id uuid not null references public.cash_shifts(id) on delete cascade,
  source_method text check (source_method in ('cash_usd', 'cash_ves', 'card', 'mobile_payment', 'usdt')),
  source_amount numeric(14,2),
  destination_method text check (destination_method in ('cash_usd', 'cash_ves', 'card', 'mobile_payment', 'usdt')),
  destination_amount numeric(14,2),
  reason text not null check (char_length(reason) between 3 and 300),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  check ((source_method is null and source_amount is null)
      or (source_method is not null and source_amount is not null and source_amount > 0)),
  check ((destination_method is null and destination_amount is null)
      or (destination_method is not null and destination_amount is not null and destination_amount > 0)),
  check (source_method is distinct from destination_method)
);
create index cash_adjustments_shift_idx on public.cash_adjustments(shift_id);
alter table public.cash_adjustments enable row level security;
revoke all on public.cash_adjustments from public, anon, authenticated;
grant select on public.cash_adjustments to authenticated;
create policy cash_adjustments_read on public.cash_adjustments for select to authenticated
using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])));
create trigger cash_adjustments_audit after insert on public.cash_adjustments
  for each row execute function private.audit_row();
create trigger cash_adjustments_immutable before update or delete on public.cash_adjustments
  for each row execute function private.audit_log_immutable();

create function public.record_cash_adjustment(
  p_id uuid, p_shift_id uuid, p_source_method text, p_source_amount numeric,
  p_destination_method text, p_destination_amount numeric, p_reason text
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_shift public.cash_shifts;
  v_existing public.cash_adjustments;
begin
  select * into v_shift from public.cash_shifts where id = p_shift_id for update;
  if v_shift.id is null or not private.has_role(v_shift.tenant_id, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(v_shift.tenant_id, 'cash') then
    raise exception 'No puedes ajustar este turno' using errcode = 'insufficient_privilege';
  end if;
  select * into v_existing from public.cash_adjustments where id = p_id and shift_id = p_shift_id;
  if found then
    if row(v_existing.source_method, v_existing.source_amount, v_existing.destination_method,
           v_existing.destination_amount, v_existing.reason)
       is distinct from row(p_source_method, p_source_amount, p_destination_method, p_destination_amount, btrim(p_reason)) then
      raise exception 'Ese identificador corresponde a otro ajuste' using errcode = 'unique_violation';
    end if;
    return p_id;
  end if;
  if v_shift.status <> 'open' then
    raise exception 'El ajuste requiere un turno abierto' using errcode = 'check_violation';
  end if;
  if coalesce(p_source_amount, 0) <> round(coalesce(p_source_amount, 0), 2)
    or coalesce(p_destination_amount, 0) <> round(coalesce(p_destination_amount, 0), 2) then
    raise exception 'Ingresa montos con hasta dos decimales' using errcode = 'check_violation';
  end if;
  insert into public.cash_adjustments (id, tenant_id, shift_id, source_method, source_amount,
    destination_method, destination_amount, reason, created_by)
  values (p_id, v_shift.tenant_id, p_shift_id, p_source_method, p_source_amount,
    p_destination_method, p_destination_amount, btrim(p_reason), auth.uid());
  return p_id;
end;
$$;
revoke all on function public.record_cash_adjustment(uuid, uuid, text, numeric, text, numeric, text) from public, anon;
grant execute on function public.record_cash_adjustment(uuid, uuid, text, numeric, text, numeric, text) to authenticated;


create or replace function private.shift_expected(p_shift_id uuid)
returns table (
  cash_usd numeric, cash_ves numeric, card_ves numeric, mobile_ves numeric, usdt numeric, sales_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with sh as (
    select * from public.cash_shifts where id = p_shift_id
  ), sales as (
    select s.* from public.sales s, sh where s.shift_id = sh.id and s.status = 'completed'
  ), pays as (
    select p.method, sum(p.amount) as amount
    from public.sale_payments p join sales s on s.id = p.sale_id
    group by p.method
  ), mov as (
    select currency,
           sum(case when kind = 'deposit' then amount else -amount end) as net
    from public.cash_movements where shift_id = p_shift_id
    group by currency
  ), adjustment_legs as (
    select source_method as method, -source_amount as amount from public.cash_adjustments
    where shift_id = p_shift_id and source_method is not null
    union all
    select destination_method, destination_amount from public.cash_adjustments
    where shift_id = p_shift_id and destination_method is not null
  ), adjustments as (
    select method, sum(amount) as amount from adjustment_legs group by method
  )
  select
    sh.opening_usd + coalesce((select amount from pays where method = 'cash_usd'), 0)
      + coalesce((select amount from adjustments where method = 'cash_usd'), 0)
      - coalesce((select sum(change_usd) from sales), 0)
      + coalesce((select net from mov where currency = 'USD'), 0),
    sh.opening_ves + coalesce((select amount from pays where method = 'cash_ves'), 0)
      + coalesce((select amount from adjustments where method = 'cash_ves'), 0)
      - coalesce((select sum(change_ves) from sales), 0)
      + coalesce((select net from mov where currency = 'VES'), 0),
    coalesce((select amount from pays where method = 'card'), 0)
      + coalesce((select amount from adjustments where method = 'card'), 0),
    coalesce((select amount from pays where method = 'mobile_payment'), 0)
      + coalesce((select amount from adjustments where method = 'mobile_payment'), 0),
    coalesce((select amount from pays where method = 'usdt'), 0)
      + coalesce((select amount from adjustments where method = 'usdt'), 0),
    (select count(*)::int from sales)
  from sh;
$$;
