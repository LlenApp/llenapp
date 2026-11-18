-- =====================================================================
-- Phase 4: ready to sell.
--   * Platform overview and suspend/reactivate companies (superadmin).
--   * Onboarding RPC used by the "new company" wizard.
--   * Product template for water plants.
--   * Demo company with fictitious data (14 days of activity).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Platform overview
-- ---------------------------------------------------------------------
create function public.platform_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Solo el administrador de la plataforma' using errcode = 'insufficient_privilege';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'name', t.name, 'slug', t.slug, 'is_active', t.is_active, 'created_at', t.created_at,
      'members', (select count(*) from public.tenant_members m where m.tenant_id = t.id and m.is_active),
      'owner', (select coalesce(nullif(p.full_name, ''), u.email)
                from public.tenant_members m
                join auth.users u on u.id = m.user_id
                left join public.profiles p on p.id = m.user_id
                where m.tenant_id = t.id and m.role = 'owner' and m.is_active
                order by m.created_at limit 1),
      'sales_30d', (select count(*) from public.sales s
                    where s.tenant_id = t.id and s.status = 'completed' and s.created_at > now() - interval '30 days'),
      'usd_30d', (select coalesce(sum(total_usd), 0) from public.sales s
                  where s.tenant_id = t.id and s.status = 'completed' and s.created_at > now() - interval '30 days'),
      'last_sale_at', (select max(created_at) from public.sales s where s.tenant_id = t.id),
      'plan', case when exists (select 1 from public.tenant_modules tm join public.modules md on md.code = tm.module_code
                                where tm.tenant_id = t.id and tm.enabled and md.tier = 'pro') then 'pro' else 'base' end
    ) order by t.created_at)
    from public.tenants t
  ), '[]'::jsonb);
end;
$$;

create function public.set_tenant_active(p_tenant_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Solo el administrador de la plataforma' using errcode = 'insufficient_privilege';
  end if;
  update public.tenants set is_active = p_active where id = p_tenant_id;
  if not found then
    raise exception 'La empresa no existe' using errcode = 'foreign_key_violation';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Product template (water plant). Products are created INACTIVE and with
-- price 0: the owner sets real prices and activates them.
-- ---------------------------------------------------------------------
create function private.apply_water_template(p_tenant_id uuid, p_active boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
  v_row record;
  v_id uuid;
begin
  for v_row in
    select * from (values
      ('Recarga 19 L', 1, 'none', 'und', 1.00, 19::numeric, 'sale', true, true),
      ('Recarga 12 L', 2, 'none', 'und', 0.70, 12, 'sale', true, true),
      ('Recarga 5 L', 3, 'none', 'und', 0.40, 5, 'sale', true, true),
      ('Hielo 1 kg', 4, 'units', 'bolsa', 0.80, 1, 'production', false, true),
      ('Hielo 3,5 kg', 5, 'units', 'bolsa', 2.00, 3.5, 'production', false, true),
      ('Hielo 7 kg', 6, 'units', 'bolsa', 3.50, 7, 'production', false, true),
      ('Tubo hielo 1 kg', 7, 'units', 'und', 0.80, 1, 'production', false, false),
      ('Botellón nuevo 19 L', 8, 'units', 'und', 6.00, 19, 'sale', false, true),
      ('Tapa', 9, 'units', 'und', 0.25, null, null, false, false)
    ) as t(name, shortcut, stock_mode, unit_label, price, liters, consumed_at, apply_loss, web)
  loop
    if exists (select 1 from public.products where tenant_id = p_tenant_id and lower(name) = lower(v_row.name)) then
      continue;
    end if;
    insert into public.products (tenant_id, name, price_usd, shortcut, stock_mode, unit_label, sort_order, is_active, web_enabled)
    values (p_tenant_id, v_row.name, case when p_active then v_row.price else 0 end,
            case when exists (select 1 from public.products where tenant_id = p_tenant_id and shortcut = v_row.shortcut and is_active)
                 then null else v_row.shortcut end,
            v_row.stock_mode, v_row.unit_label, v_row.shortcut, p_active, v_row.web and p_active)
    returning id into v_id;
    if v_row.liters is not null then
      insert into public.product_recipes (product_id, tenant_id, liters_per_unit, consumed_at, apply_loss)
      values (v_id, p_tenant_id, v_row.liters, v_row.consumed_at, v_row.apply_loss);
    end if;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create function public.apply_product_template(p_tenant_id uuid, p_template text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (private.is_platform_admin() or private.has_role(p_tenant_id, array['owner']::public.app_role[])) then
    raise exception 'Solo el dueño o el administrador de la plataforma' using errcode = 'insufficient_privilege';
  end if;
  if p_template <> 'water_plant' then
    raise exception 'Plantilla no disponible' using errcode = 'check_violation';
  end if;
  return private.apply_water_template(p_tenant_id, false);
end;
$$;

-- ---------------------------------------------------------------------
-- Onboarding: company + owner + plan + details + optional template.
-- The owner's auth user is created first by the onboard-tenant Edge Function.
-- ---------------------------------------------------------------------
create function public.onboard_tenant(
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
  if not private.is_platform_admin() then
    raise exception 'Solo el administrador de la plataforma puede dar de alta empresas'
      using errcode = 'insufficient_privilege';
  end if;
  if p_plan not in ('base', 'pro') then
    raise exception 'Plan no válido' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.tenants where slug = lower(btrim(p_slug))) then
    raise exception 'Ya existe una empresa con esa dirección web (%). Elige otra.', lower(btrim(p_slug))
      using errcode = 'unique_violation';
  end if;

  v_tenant := public.create_tenant(p_name, p_slug, p_owner_user_id);

  update public.tenants set
    legal_name = nullif(btrim(p_legal_name), ''),
    tax_id = nullif(upper(btrim(p_tax_id)), ''),
    phone = nullif(regexp_replace(coalesce(p_phone, ''), '[\s()-]', '', 'g'), ''),
    address = nullif(btrim(p_address), '')
  where id = v_tenant;

  if p_plan = 'pro' then
    insert into public.tenant_modules (tenant_id, module_code)
    select v_tenant, code from public.modules where tier = 'pro'
    on conflict (tenant_id, module_code) do update set enabled = true;
  end if;

  if p_template = 'water_plant' then
    perform private.apply_water_template(v_tenant, false);
  end if;

  return v_tenant;
end;
$$;

-- ---------------------------------------------------------------------
-- Demo company (fictitious data) for sales presentations.
-- The caller (platform admin) becomes its owner. Idempotent: if the demo
-- exists, it just returns its id.
-- ---------------------------------------------------------------------
create function public.create_demo_tenant()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_tenant uuid;
  v_register uuid;
  v_shift uuid;
  v_day date;
  v_today date;
  v_open timestamptz;
  v_sale uuid;
  v_n integer;
  v_product record;
  v_method text;
  v_total numeric;
  v_rate numeric := 950;
  v_exp record;
  v_zone uuid;
  v_slot uuid;
  v_order uuid;
  v_names text[] := array['María González', 'José Rodríguez', 'Carmen Pérez', 'Luis Hernández', 'Ana Martínez',
                          'Pedro Ramírez', 'Rosa Torres', 'Carlos Díaz', 'Elena Rojas', 'Miguel Silva',
                          'Gabriela Mendoza', 'Jesús Castillo'];
begin
  if not private.is_platform_admin() then
    raise exception 'Solo el administrador de la plataforma' using errcode = 'insufficient_privilege';
  end if;

  select id into v_tenant from public.tenants where slug = 'demo';
  if v_tenant is not null then
    insert into public.tenant_members (tenant_id, user_id, role) values (v_tenant, v_me, 'owner')
    on conflict (tenant_id, user_id) do update set role = 'owner', is_active = true;
    return v_tenant;
  end if;

  perform setseed(0.42);  -- same demo every time

  insert into public.tenants (name, slug, legal_name, tax_id, phone, address, settings)
  values ('Agua Demo', 'demo', 'Agua Demo, C.A. (datos ficticios)', 'J-00000000-0', '+584140000000',
          'Av. Bolívar Norte, Valencia (ficticia)',
          '{"inventory": {"on_insufficient": "warn"}, "customers": {"reminder_days": 7}}')
  returning id into v_tenant;

  insert into public.tenant_members (tenant_id, user_id, role, can_dispatch) values (v_tenant, v_me, 'owner', true);
  insert into public.tenant_modules (tenant_id, module_code)
  select v_tenant, code from public.modules where tier in ('base', 'pro');

  v_today := private.tenant_today(v_tenant);
  -- Same rate for the whole demo (so every sale and payment adds up), dated
  -- today too so the panel does not warn about an old rate.
  insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source)
  values (v_tenant, v_today - 20, v_rate, 'bcv'), (v_tenant, v_today, v_rate, 'bcv');

  perform private.apply_water_template(v_tenant, true);
  update public.products set stock_qty = case name
      when 'Hielo 1 kg' then 400 when 'Hielo 3,5 kg' then 150 when 'Hielo 7 kg' then 80
      when 'Tubo hielo 1 kg' then 120 when 'Botellón nuevo 19 L' then 40 when 'Tapa' then 300 else 0 end
  where tenant_id = v_tenant;

  insert into public.tanks (tenant_id, name, capacity_l, water_type, level_l, sort_order)
  select v_tenant, n, c, k, l, o from (values
    ('Filtrado 1', 1000, 'filtered', 100000, 1), ('Filtrado 2', 1000, 'filtered', 100000, 2),
    ('Crudo 1', 1200, 'raw', 1100, 3), ('Crudo 2', 1200, 'raw', 950, 4), ('Crudo 3', 1200, 'raw', 600, 5),
    ('Crudo 4', 1000, 'raw', 300, 6)
  ) as t(n, c, k, l, o);

  select id into v_register from public.cash_registers where tenant_id = v_tenant limit 1;

  -- 14 days of plant sales, one shift per day.
  for d in reverse 14..1 loop
    v_day := v_today - d;
    v_open := (v_day::timestamp + time '08:00') at time zone 'America/Caracas';

    insert into public.cash_shifts (tenant_id, register_id, opened_by, opened_at, opening_usd, opening_ves)
    values (v_tenant, v_register, v_me, v_open, 20, 2000) returning id into v_shift;

    v_n := 8 + floor(random() * 10)::int;
    for s in 1..v_n loop
      select id, price_usd into v_product from public.products
      where tenant_id = v_tenant and is_active and name <> 'Tapa'
      order by case when name like 'Recarga 19%' then random() * 0.4 else random() end limit 1;

      v_total := v_product.price_usd * (1 + floor(random() * 3)::int);
      v_method := (array['cash_usd', 'mobile_payment', 'card', 'cash_ves', 'mobile_payment'])[1 + floor(random() * 5)::int];
      v_sale := gen_random_uuid();

      perform public.create_sale(v_tenant, v_sale,
        jsonb_build_array(jsonb_build_object('product_id', v_product.id, 'qty', round(v_total / v_product.price_usd))),
        jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
          'method', v_method,
          'amount', case when v_method in ('cash_usd') then v_total else round(v_total * v_rate, 2) end,
          'reference', case when v_method = 'mobile_payment' then lpad(floor(random() * 999999)::int::text, 6, '0') end))),
        0, 0, null, null, null, v_register);

      update public.sales set created_at = v_open + make_interval(mins => s * 35 + floor(random() * 20)::int)
      where id = v_sale;
    end loop;

    -- Close: exact count most days, $2 short on one day for the demo.
    select * into v_exp from private.shift_expected(v_shift);
    update public.cash_shifts set
      status = 'closed', closed_by = v_me, closed_at = v_open + interval '10 hours',
      expected_cash_usd = round(v_exp.cash_usd, 2), expected_cash_ves = round(v_exp.cash_ves, 2),
      expected_card_ves = round(v_exp.card_ves, 2), expected_mobile_ves = round(v_exp.mobile_ves, 2),
      expected_usdt = round(v_exp.usdt, 2), sales_count = v_exp.sales_count,
      counted_cash_usd = round(v_exp.cash_usd, 2) - case when d = 3 then 2 else 0 end,
      counted_cash_ves = round(v_exp.cash_ves, 2), counted_card_ves = round(v_exp.card_ves, 2),
      counted_mobile_ves = round(v_exp.mobile_ves, 2), counted_usdt = round(v_exp.usdt, 2),
      notes = case when d = 3 then 'Faltaron $2 (demo)' end
    where id = v_shift;
  end loop;

  -- Old mobile payments are verified; the last two days stay pending.
  update public.sale_payments p set verification = 'verified', verified_by = v_me, verified_at = s.created_at + interval '1 day'
  from public.sales s
  where s.id = p.sale_id and p.tenant_id = v_tenant and p.method = 'mobile_payment'
    and s.created_at < (v_today - 2)::timestamp;

  -- Realistic stock and tank levels after all that selling.
  update public.products set stock_qty = case name
      when 'Hielo 1 kg' then 85 when 'Hielo 3,5 kg' then 32 when 'Hielo 7 kg' then 14
      when 'Tubo hielo 1 kg' then 26 when 'Botellón nuevo 19 L' then 9 when 'Tapa' then 140 else stock_qty end
  where tenant_id = v_tenant;
  update public.tanks set level_l = case name when 'Filtrado 1' then 720 when 'Filtrado 2' then 540 else level_l end
  where tenant_id = v_tenant and water_type = 'filtered';

  -- Customers and orders.
  select id into v_zone from public.delivery_zones where tenant_id = v_tenant order by sort_order limit 1;
  select id into v_slot from public.delivery_slots where tenant_id = v_tenant order by sort_order limit 1;

  for i in 1..array_length(v_names, 1) loop
    insert into public.customers (tenant_id, phone, name, address, zone_id, bottles_held, orders_count, last_order_at)
    values (v_tenant, '58414' || lpad((1000000 + i * 7919)::text, 7, '0'), v_names[i],
            'Calle ' || i || ', casa ' || (10 + i) || ' (ficticia)', v_zone, (i % 3),
            1 + (i % 4), now() - make_interval(days => 2 + i));

    if i <= 6 then
      v_order := private.insert_order(v_tenant, case when i % 2 = 0 then 'web' else 'staff' end,
        '0414' || lpad((1000000 + i * 7919)::text, 7, '0'), v_names[i],
        'Calle ' || i || ', casa ' || (10 + i) || ' (ficticia)', v_zone, v_slot, v_today,
        (select jsonb_build_array(jsonb_build_object('product_id', id, 'qty', 1 + (i % 3)))
         from public.products where tenant_id = v_tenant and name = 'Recarga 19 L'),
        'cash_usd', null, false);
      if i in (3, 4) then
        update public.orders set status = 'confirmed', driver_id = v_me, confirmed_at = now() where id = v_order;
      elsif i = 5 then
        update public.orders set status = 'dispatched', driver_id = v_me, confirmed_at = now(), dispatched_at = now() where id = v_order;
      end if;
    end if;
  end loop;

  return v_tenant;
end;
$$;

-- ---------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------
revoke all on function private.apply_water_template(uuid, boolean) from public, anon, authenticated;

revoke all on function
  public.platform_overview(),
  public.set_tenant_active(uuid, boolean),
  public.apply_product_template(uuid, text),
  public.onboard_tenant(text, text, uuid, text, text, text, text, text, text),
  public.create_demo_tenant()
from public, anon;

grant execute on function
  public.platform_overview(),
  public.set_tenant_active(uuid, boolean),
  public.apply_product_template(uuid, text),
  public.onboard_tenant(text, text, uuid, text, text, text, text, text, text),
  public.create_demo_tenant()
to authenticated;
