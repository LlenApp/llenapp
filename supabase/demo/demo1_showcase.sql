-- =====================================================================
-- Showcase data for the DEMO company "demo1" (llenapp.com/demo1).
-- Requested by the owner on 2026-12-02 to show LlenApp to prospects.
-- NOT a migration and NOT for real companies. Delete demo1 from Control
-- (Zona de riesgo -> Eliminar empresa) when it is no longer needed.
--
-- Uses the system's own functions, so stock, water, cash shifts, reports
-- and audit stay consistent. All names and phone numbers are fictitious.
-- Runs in one transaction: any error leaves nothing behind.
-- =====================================================================
begin;

do $$
declare
  tz constant text := 'America/Caracas';
  t uuid;
  o uuid;
  reg uuid;
  luis uuid := gen_random_uuid();
  ana uuid := gen_random_uuid();
  sellers uuid[];
  z_val uuid; z_nag uuid; z_sd uuid; z_toc uuid;
  s_am uuid; s_pm uuid;
  t_a uuid; t_b uuid; t_c uuid;
  p19 uuid; p12 uuid; p5 uuid; h1 uuid; h35 uuid; h7 uuid; tapa uuid; bot uuid;
  prod uuid[]; price numeric[]; cum numeric[];
  cust_names text[] := array['María González', 'José Rodríguez', 'Carmen Pérez', 'Luis Hernández', 'Ana Martínez',
    'Pedro Ramírez', 'Rosa Torres', 'Jorge Díaz', 'Yolanda Morales', 'Carlos Rojas', 'Daniela Castillo',
    'Ramón Suárez', 'Gabriela Flores', 'Miguel Romero'];
  cust_phones text[] := '{}';
  today date := (now() at time zone tz)::date;
  d date; k int; j int; n int; idx int;
  sh uuid; ex record; rv numeric; rd date;
  ts timestamptz; times timestamptz[];
  items jsonb; pays jsonb; total numeric; pay numeric; chg_ves numeric; r numeric; q int;
  cname text; cphone text; c int;
  ord jsonb; o1 uuid; o2 uuid; o3 uuid; o4 uuid; o5 uuid; o6 uuid;
  pp record;
  pid uuid;
begin
  select id into t from public.tenants where slug = 'demo1';
  if t is null then raise exception 'demo1 does not exist'; end if;
  select user_id into o from public.tenant_members where tenant_id = t and role = 'owner' order by created_at limit 1;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', o, 'role', 'authenticated')::text, true);
  select id into reg from public.cash_registers where tenant_id = t and is_active order by sort_order, name limit 1;

  -- Company ------------------------------------------------------------
  update public.tenants set
    name = 'Agua Cristalina (demo)', legal_name = 'Agua Cristalina, C.A. (demo)', tax_id = 'J-00000000-0',
    address = 'Av. Bolívar Norte, Naguanagua, Carabobo',
    settings = settings || jsonb_build_object(
      'payments', jsonb_build_object('mobile_bank', 'Banco (demo)', 'mobile_phone', '0412-000-0000',
                                     'mobile_id', 'J-00000000-0', 'binance', 'demo@agua-cristalina.test'),
      'water', jsonb_build_object('refill_loss_pct', 2),
      'web', jsonb_build_object('max_orders_per_hour', 5))
  where id = t;
  update public.profiles set full_name = 'Dueño Demo' where id = o;

  -- Staff: two PIN-only sellers (nobody can sign in with these accounts) --
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values
    ('00000000-0000-0000-0000-000000000000', luis, 'authenticated', 'authenticated', 'demo-luis@staff.invalid', '', now(),
     '{"provider":"email","providers":["email"],"pin_only":true}', '{"full_name":"Luis Pérez"}', now(), now(), '', '', '', ''),
    ('00000000-0000-0000-0000-000000000000', ana, 'authenticated', 'authenticated', 'demo-ana@staff.invalid', '', now(),
     '{"provider":"email","providers":["email"],"pin_only":true}', '{"full_name":"Ana Rodríguez"}', now(), now(), '', '', '', '');
  update public.profiles set full_name = 'Luis Pérez' where id = luis;
  update public.profiles set full_name = 'Ana Rodríguez' where id = ana;
  perform public.upsert_tenant_member(t, luis, 'seller', true, true);
  perform public.upsert_tenant_member(t, ana, 'seller', false, true);
  perform public.set_member_pin(t, luis, '2580');
  perform public.set_member_pin(t, ana, '3691');
  sellers := array[o, luis, ana, ana, luis];

  -- Zones and slots ----------------------------------------------------
  insert into public.delivery_zones (tenant_id, name, sort_order) values (t, 'San Diego', 3), (t, 'Tocuyito', 4);
  select id into z_val from public.delivery_zones where tenant_id = t and name = 'Valencia';
  select id into z_nag from public.delivery_zones where tenant_id = t and name = 'Naguanagua';
  select id into z_sd from public.delivery_zones where tenant_id = t and name = 'San Diego';
  select id into z_toc from public.delivery_zones where tenant_id = t and name = 'Tocuyito';
  select id into s_am from public.delivery_slots where tenant_id = t and is_active order by sort_order limit 1;
  select id into s_pm from public.delivery_slots where tenant_id = t and is_active order by sort_order desc limit 1;

  -- Products -----------------------------------------------------------
  select id into p19 from public.products where tenant_id = t and name = 'Recarga 19 L';
  select id into p12 from public.products where tenant_id = t and name = 'Recarga 12 L';
  select id into p5 from public.products where tenant_id = t and name = 'Recarga 5 L';
  select id into h1 from public.products where tenant_id = t and name = 'Hielo 1 kg';
  select id into h35 from public.products where tenant_id = t and name = 'Hielo 3,5 kg';
  select id into h7 from public.products where tenant_id = t and name = 'Hielo 7 kg';
  select id into tapa from public.products where tenant_id = t and name = 'Tapa';
  select id into bot from public.products where tenant_id = t and name = 'Botellón nuevo 19 L';
  update public.products set price_usd = 1.00, web_enabled = true where id = p19;
  update public.products set price_usd = 0.70, web_enabled = true where id = p12;
  update public.products set price_usd = 0.35, web_enabled = true where id = p5;
  update public.products set price_usd = 0.80 where id = h1;
  update public.products set price_usd = 2.00 where id = h35;
  update public.products set price_usd = 3.50 where id = h7;
  update public.products set price_usd = 0.20 where id = tapa;
  update public.products set price_usd = 6.00, is_active = true, web_enabled = true where id = bot;
  prod  := array[p19, p12, p5, h1, h35, h7, tapa, bot];
  price := array[1.00, 0.70, 0.35, 0.80, 2.00, 3.50, 0.20, 6.00];
  cum   := array[0.45, 0.57, 0.67, 0.75, 0.83, 0.88, 0.95, 1.00];
  -- Enough stock while the history is generated (the real count is set at the end).
  foreach pid in array array[h1, h35, h7, tapa, bot] loop
    perform public.adjust_stock(pid, 1000, 'Inventario inicial');
  end loop;

  -- Tanks --------------------------------------------------------------
  select id into t_a from public.tanks where tenant_id = t and water_type = 'filtered' order by created_at limit 1;
  update public.tanks set name = 'Filtrada A', capacity_l = 5000 where id = t_a;
  insert into public.tanks (tenant_id, name, capacity_l, water_type, sort_order) values
    (t, 'Filtrada B', 5000, 'filtered', 2) returning id into t_b;
  insert into public.tanks (tenant_id, name, capacity_l, water_type, sort_order) values
    (t, 'Cisterna', 10000, 'raw', 0) returning id into t_c;
  perform public.adjust_tank_level(t_a, 4600, 'Medición inicial');
  perform public.adjust_tank_level(t_b, 4200, 'Medición inicial');
  perform public.adjust_tank_level(t_c, 6000, 'Medición inicial');

  -- Customers ----------------------------------------------------------
  for c in 1..array_length(cust_names, 1) loop
    cust_phones := cust_phones || format('0412000%s', lpad((100 + c)::text, 4, '0'));
    perform public.create_customer(t, cust_phones[c], cust_names[c],
      format('Calle %s, casa %s', 10 + c, c * 3),
      (array[z_val, z_nag, z_sd, z_toc])[1 + c % 4], null);
  end loop;
  update public.customers set bottles_held = 1 + (abs(hashtext(name)) % 3) where tenant_id = t;

  -- BCV history in the database starts on 2026-11-27: the demo's first days
  -- get a manual rate (only in this demo company).
  insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source, created_by)
  select t, x.dd, 924.0 + (x.dd - (today - 8)) * 0.6, 'manual', o
  from generate_series(today - 8, today - 1, interval '1 day') as g(day), lateral (select g.day::date as dd) x
  where not exists (select 1 from public.exchange_rates e where e.tenant_id = t and e.rate_date <= x.dd);

  perform setseed(0.42);

  -- Seven days of sales, one closed shift per day ----------------------
  for k in reverse 7..1 loop
    d := today - k;
    sh := public.open_shift(t, reg, 20, 8000, null);
    update public.cash_shifts set opened_at = (d + time '07:30') at time zone tz where id = sh;

    perform public.record_filtration(t_c, t_a, 300);
    perform public.record_filtration(t_c, t_b, 250);
    if k % 2 = 0 then perform public.record_cistern_fill(t_c, 1500, 'Cisterna del día'); end if;

    select r2.rate_ves, r2.rate_date into rv, rd from public.exchange_rates r2
    where r2.tenant_id = t and r2.rate_date <= d order by r2.rate_date desc, (r2.source = 'manual') desc limit 1;

    n := 18 + floor(random() * 13)::int;
    times := array(select (d + time '07:45' + random() * interval '10 hours 45 minutes') at time zone tz
                   from generate_series(1, n) order by 1);

    foreach ts in array times loop
      items := '[]'; total := 0;
      for j in 1..(1 + (random() < 0.25)::int) loop
        r := random();
        idx := (select min(g.pos) from generate_subscripts(cum, 1) g(pos) where cum[g.pos] >= r);
        q := case when idx = 1 then 1 + floor(random() * 3)::int
                  when idx = 7 then 1 + floor(random() * 4)::int
                  when idx = 8 then 1
                  else 1 + floor(random() * 2)::int end;
        items := items || jsonb_build_object('product_id', prod[idx], 'qty', q);
        total := total + price[idx] * q;
      end loop;

      r := random(); chg_ves := 0;
      if r < 0.40 then
        pays := jsonb_build_array(jsonb_build_object('method', 'mobile_payment', 'amount', round(total * rv, 2),
                  'reference', lpad((floor(random() * 999999))::int::text, 6, '0')));
      elsif r < 0.62 then
        pay := ceil(total);
        chg_ves := round((pay - total) * rv, 2);
        pays := jsonb_build_array(jsonb_build_object('method', 'cash_usd', 'amount', pay));
      elsif r < 0.78 then
        pay := ceil(total * rv / 10) * 10;
        chg_ves := round(pay - total * rv, 2);
        pays := jsonb_build_array(jsonb_build_object('method', 'cash_ves', 'amount', pay));
      elsif r < 0.93 then
        pays := jsonb_build_array(jsonb_build_object('method', 'card', 'amount', round(total * rv, 2)));
      else
        pays := jsonb_build_array(jsonb_build_object('method', 'usdt', 'amount', total));
      end if;

      cname := null; cphone := null;
      if random() < 0.4 then
        c := 1 + floor(random() * array_length(cust_names, 1))::int;
        cname := cust_names[c];
        cphone := '58' || substr(cust_phones[c], 2);
      end if;

      perform private.record_sale(t, gen_random_uuid(), sellers[1 + floor(random() * 5)::int], items, pays,
        0, chg_ves, cname, cphone, sh, rv, rd, ts, false);
    end loop;

    select * into ex from private.shift_expected(sh);
    perform public.close_shift(sh,
      greatest(ex.cash_usd - case when k = 3 then 1 else 0 end, 0), greatest(ex.cash_ves, 0),
      ex.card_ves, ex.mobile_ves, ex.usdt,
      case when k = 3 then 'Faltó $1 en efectivo' end, null);
    update public.cash_shifts set closed_at = (d + time '18:50') at time zone tz where id = sh;
  end loop;

  -- Today's shift stays open, ready to sell during the demo.
  sh := public.open_shift(t, reg, 20, 8000, null);

  -- Mobile payments of past days already checked against the bank.
  for pp in
    select p.id from public.sale_payments p join public.sales s on s.id = p.sale_id
    where p.tenant_id = t and p.verification = 'pending' and (s.created_at at time zone tz)::date < today - 1
  loop
    perform public.verify_payment(pp.id, true, 'Visto en el banco');
  end loop;

  -- Orders in every state ---------------------------------------------
  perform set_config('request.jwt.claims', '', true);  -- web orders have no author
  o1 := private.insert_order(t, 'web', cust_phones[1], cust_names[1], 'Calle 11, casa 3', z_nag, s_am, today,
    jsonb_build_array(jsonb_build_object('product_id', p19, 'qty', 3)), 'mobile_payment', 'Tocar el timbre', true);
  o2 := private.insert_order(t, 'web', cust_phones[5], cust_names[5], 'Calle 15, casa 15', z_sd, s_pm, today,
    jsonb_build_array(jsonb_build_object('product_id', p19, 'qty', 2), jsonb_build_object('product_id', p5, 'qty', 2)),
    'mobile_payment', null, true);
  o3 := private.insert_order(t, 'web', cust_phones[8], cust_names[8], 'Calle 18, casa 24', z_val, s_am, today + 1,
    jsonb_build_array(jsonb_build_object('product_id', p12, 'qty', 2)), 'cash_usd', null, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', o, 'role', 'authenticated')::text, true);

  ord := public.create_staff_order(t, cust_phones[3], cust_names[3], 'Calle 13, casa 9', z_toc, s_am, today,
    jsonb_build_array(jsonb_build_object('product_id', p19, 'qty', 4)), 'cash_usd', 'Cliente fijo de los martes');
  o4 := (ord ->> 'id')::uuid;
  ord := public.create_staff_order(t, cust_phones[6], cust_names[6], 'Calle 16, casa 18', z_nag, s_am, today,
    jsonb_build_array(jsonb_build_object('product_id', p19, 'qty', 2), jsonb_build_object('product_id', bot, 'qty', 1)),
    'card', null);
  o5 := (ord ->> 'id')::uuid;
  ord := public.create_staff_order(t, cust_phones[10], cust_names[10], 'Calle 20, casa 30', z_val, s_pm, today,
    jsonb_build_array(jsonb_build_object('product_id', p19, 'qty', 2)), 'cash_usd', null);
  o6 := (ord ->> 'id')::uuid;

  insert into public.order_payment_reports (tenant_id, order_id, method, amount, currency, reference)
  values (t, o2, 'mobile_payment', round((2 * 1.00 + 2 * 0.35) * (select rate_ves from private.current_rate(t)), 2), 'VES', '458812');

  perform public.update_order(o4, 'confirmed', luis);
  perform public.update_order(o5, 'confirmed', luis);
  perform public.update_order(o5, 'dispatched');
  perform public.update_order(o6, 'confirmed', o);
  perform public.update_order(o6, 'dispatched');
  perform public.deliver_order(o6, jsonb_build_array(jsonb_build_object('method', 'cash_usd', 'amount', 2)), 0, 0, reg, 2, 1);

  -- Water quality: two readings per day of the past week ----------------
  for k in 1..7 loop
    insert into public.quality_checks (tenant_id, point, tank_id, tds_ppm, ph, chlorine_ppm, created_by, created_at) values
      (t, 'Salida ósmosis', null, round((18 + random() * 14)::numeric, 1), round((7.0 + random() * 0.5)::numeric, 2),
       round((random() * 0.15)::numeric, 2), o, ((today - k) + time '08:10') at time zone tz),
      (t, 'Tanque Filtrada A', t_a, round((20 + random() * 15)::numeric, 1), round((7.1 + random() * 0.4)::numeric, 2),
       round((random() * 0.2)::numeric, 2), o, ((today - k) + time '14:30') at time zone tz);
  end loop;

  -- Maintenance done recently ------------------------------------------
  for pp in select id from public.maintenance_tasks where tenant_id = t and is_active order by sort_order limit 3 loop
    perform public.complete_maintenance(pp.id, 'Hecho según el plan');
  end loop;

  -- Physical count at the end of the week ------------------------------
  perform public.adjust_stock(h1, 48, 'Conteo semanal');
  perform public.adjust_stock(h35, 22, 'Conteo semanal');
  perform public.adjust_stock(h7, 11, 'Conteo semanal');
  perform public.adjust_stock(tapa, 260, 'Conteo semanal');
  perform public.adjust_stock(bot, 18, 'Conteo semanal');
  perform public.adjust_tank_level(t_a, 3400, 'Medición semanal');
  perform public.adjust_tank_level(t_b, 2900, 'Medición semanal');
end $$;

commit;
