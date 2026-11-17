-- Critical RPC tests: sales, water deduction, stock, voids, PIN, notes.
-- Run with: npm run test:db
begin;

create extension if not exists pgtap with schema extensions;

select plan(66);

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create function pg_temp.new_user(p_email text, p_name text) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
          p_email, jsonb_build_object('full_name', p_name));
  return v_id;
end $$;

create function pg_temp.login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create temp table ids (k text primary key, v uuid);
create temp table vals (k text primary key, v text);
grant select, insert, update on ids, vals to authenticated;
grant select on ids, vals to anon;

create function pg_temp.id(p_k text) returns uuid language sql stable as $$ select v from ids where k = p_k $$;
create function pg_temp.val(p_k text) returns text language sql stable as $$ select v from vals where k = p_k $$;
create function pg_temp.filtered() returns numeric language sql stable as
  $$ select sum(level_l) from public.tanks where tenant_id = pg_temp.id('t') and water_type = 'filtered' $$;
create function pg_temp.level(p_k text) returns numeric language sql stable as
  $$ select level_l from public.tanks where id = pg_temp.id(p_k) $$;
create function pg_temp.stock(p_k text) returns numeric language sql stable as
  $$ select stock_qty from public.products where id = pg_temp.id(p_k) $$;
create function pg_temp.items(p_k text, p_qty numeric) returns jsonb language sql stable as
  $$ select jsonb_build_array(jsonb_build_object('product_id', pg_temp.id(p_k), 'qty', p_qty)) $$;
create function pg_temp.pay(p_method text, p_amount numeric, p_ref text default null) returns jsonb
  language sql immutable as
  $$ select jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('method', p_method, 'amount', p_amount, 'reference', p_ref))) $$;

grant execute on all functions in schema pg_temp to authenticated, anon;

-- ---------------------------------------------------------------------
-- Fixture
-- ---------------------------------------------------------------------
insert into ids values
  ('owner',   pg_temp.new_user('o@t.test', 'Olga Dueña')),
  ('seller',  pg_temp.new_user('s@t.test', 'Sergio Vendedor')),
  ('station', pg_temp.new_user('d@t.test', 'Laptop')),
  ('owner2',  pg_temp.new_user('o2@t.test', 'Otro Dueño')),
  ('t',       gen_random_uuid()),
  ('t2',      gen_random_uuid()),
  ('F1',      gen_random_uuid()),
  ('F2',      gen_random_uuid()),
  ('R1',      gen_random_uuid()),
  ('W',       gen_random_uuid()),
  ('I',       gen_random_uuid()),
  ('C',       gen_random_uuid()),
  ('X',       gen_random_uuid()),
  ('s1',      gen_random_uuid()),
  ('s2',      gen_random_uuid()),
  ('s3',      gen_random_uuid()),
  ('s4',      gen_random_uuid()),
  ('s5',      gen_random_uuid()),
  ('s6',      gen_random_uuid());

insert into public.tenants (id, name, slug) values
  (pg_temp.id('t'), 'Planta Test', 'planta-test'),
  (pg_temp.id('t2'), 'Otra Planta', 'otra-planta');
insert into public.tenant_modules (tenant_id, module_code)
select t, code from public.modules, unnest(array[pg_temp.id('t'), pg_temp.id('t2')]) t where tier = 'base';
-- These tests focus on sales and water; cash shifts are covered in 03_cash.
update public.tenant_modules set enabled = false where module_code = 'cash';
insert into public.tenant_members (tenant_id, user_id, role) values
  (pg_temp.id('t'), pg_temp.id('owner'), 'owner'),
  (pg_temp.id('t'), pg_temp.id('seller'), 'seller'),
  (pg_temp.id('t'), pg_temp.id('station'), 'station'),
  (pg_temp.id('t2'), pg_temp.id('owner2'), 'owner');

insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source)
values (pg_temp.id('t'), private.tenant_today(pg_temp.id('t')), 100, 'bcv');

insert into public.tanks (id, tenant_id, name, capacity_l, water_type, level_l) values
  (pg_temp.id('F1'), pg_temp.id('t'), 'F1', 1000, 'filtered', 100),
  (pg_temp.id('F2'), pg_temp.id('t'), 'F2', 1000, 'filtered', 50),
  (pg_temp.id('R1'), pg_temp.id('t'), 'R1', 1000, 'raw', 500);

insert into public.products (id, tenant_id, name, price_usd, stock_mode, stock_qty, is_active) values
  (pg_temp.id('W'), pg_temp.id('t'), 'Recarga 19', 1.00, 'none', 0, true),
  (pg_temp.id('I'), pg_temp.id('t'), 'Hielo 1 kg', 0.80, 'units', 5, true),
  (pg_temp.id('C'), pg_temp.id('t'), 'Tapa', 0.25, 'units', 2, true),
  (pg_temp.id('X'), pg_temp.id('t'), 'Viejo', 9.00, 'none', 0, false);
insert into public.product_recipes (product_id, tenant_id, liters_per_unit, consumed_at, apply_loss) values
  (pg_temp.id('W'), pg_temp.id('t'), 19, 'sale', true),
  (pg_temp.id('I'), pg_temp.id('t'), 1, 'production', false);

-- ---------------------------------------------------------------------
-- PIN
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('owner'));
select throws_ok($$ select public.set_member_pin(pg_temp.id('t'), pg_temp.id('seller'), '1234') $$,
  '23514', null, 'Trivial PINs are rejected');
select lives_ok($$ select public.set_member_pin(pg_temp.id('t'), pg_temp.id('seller'), '2468') $$,
  'Owner sets the seller PIN');
select throws_ok($$ select public.set_member_pin(pg_temp.id('t'), pg_temp.id('owner'), '2468') $$,
  '23505', null, 'Two people cannot share a PIN');
select throws_ok($$ select public.set_member_pin(pg_temp.id('t'), pg_temp.id('station'), '9753') $$,
  '23514', null, 'A station cannot have a PIN');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('seller'));
select throws_ok($$ select public.set_member_pin(pg_temp.id('t'), pg_temp.id('seller'), '8642') $$,
  '42501', null, 'A seller cannot set PINs');
select pg_temp.logout();

-- ---------------------------------------------------------------------
-- Station + PIN session
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('station'));

select throws_ok(
  $$ select public.create_sale(pg_temp.id('t'), pg_temp.id('s1'), pg_temp.items('W', 2), pg_temp.pay('cash_usd', 2)) $$,
  '42501', 'Ingresa tu PIN para continuar',
  'A station cannot sell without a PIN'
);

select is((public.pos_unlock(pg_temp.id('t'), '0000') ->> 'ok')::boolean, false, 'Wrong PIN is rejected');

insert into vals select 'unlock', public.pos_unlock(pg_temp.id('t'), '2468')::text;
select is((pg_temp.val('unlock')::jsonb ->> 'seller_id')::uuid, pg_temp.id('seller'), 'Right PIN identifies the seller');
insert into vals values ('token', pg_temp.val('unlock')::jsonb ->> 'token');

select throws_ok(
  $$ select public.create_sale(pg_temp.id('t'), pg_temp.id('s1'), pg_temp.items('W', 2),
       pg_temp.pay('cash_usd', 5), 3, 0, 'not-a-real-token') $$,
  '42501', null, 'A forged POS token is rejected'
);

-- Sale 1: 2 refills, pays 5 USD cash, change 3 USD.
insert into vals select 's1', public.create_sale(pg_temp.id('t'), pg_temp.id('s1'), pg_temp.items('W', 2),
  pg_temp.pay('cash_usd', 5), 3, 0, pg_temp.val('token'))::text;
select is((pg_temp.val('s1')::jsonb ->> 'number')::int, 1, 'First sale gets note number 1');
select is((pg_temp.val('s1')::jsonb ->> 'total_usd')::numeric, 2.00, 'Total is computed on the server');

-- Retrying the same sale does not duplicate it.
select is(
  (public.create_sale(pg_temp.id('t'), pg_temp.id('s1'), pg_temp.items('W', 2),
     pg_temp.pay('cash_usd', 5), 3, 0, pg_temp.val('token')) ->> 'duplicate')::boolean,
  true, 'Retried sale returns the original'
);
select pg_temp.logout();

select is((select count(*)::int from public.sales where tenant_id = pg_temp.id('t')), 1, 'Retry created no extra sale');
select results_eq(
  $$ select seller_id, recorded_by, rate_ves, total_ves from public.sales where id = pg_temp.id('s1') $$,
  $$ values (pg_temp.id('seller'), pg_temp.id('station'), 100.0000::numeric(18,4), 200.00::numeric(14,2)) $$,
  'Sale is attributed to the PIN seller and freezes the rate'
);
select is(pg_temp.filtered(), 112.000, 'Two refills take 38 L from the filtered group');
select is(pg_temp.level('F1'), 62.000, 'Water is taken from the fullest filtered tank first');
select is(pg_temp.level('R1'), 500.000, 'Raw tanks are never touched by sales');

-- ---------------------------------------------------------------------
-- Payment validation
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('seller'));

select throws_ok(
  $$ select public.create_sale(pg_temp.id('t'), gen_random_uuid(), pg_temp.items('W', 2), pg_temp.pay('cash_usd', 1)) $$,
  '23514', null, 'Underpaid sale is rejected');
select throws_ok(
  $$ select public.create_sale(pg_temp.id('t'), gen_random_uuid(), pg_temp.items('W', 1), pg_temp.pay('cash_usd', 5), 1, 0) $$,
  '23514', null, 'Change that does not add up is rejected');
select throws_ok(
  $$ select public.create_sale(pg_temp.id('t'), gen_random_uuid(), pg_temp.items('W', 1), pg_temp.pay('card', 500), 0, 400) $$,
  '23514', null, 'Change only exists with cash payments');
select throws_ok(
  $$ select public.create_sale(pg_temp.id('t'), gen_random_uuid(), pg_temp.items('W', 1), pg_temp.pay('mobile_payment', 100)) $$,
  '23514', null, 'Mobile payment requires a reference');
select throws_ok(
  $$ select public.create_sale(pg_temp.id('t'), gen_random_uuid(), pg_temp.items('W', 1), pg_temp.pay('bitcoin', 1)) $$,
  '23514', null, 'Unknown payment methods are rejected');
select throws_ok(
  $$ select public.create_sale(pg_temp.id('t'), gen_random_uuid(), pg_temp.items('X', 1), pg_temp.pay('cash_usd', 9)) $$,
  '23514', null, 'Inactive products cannot be sold');
select throws_ok(
  $$ select public.create_sale(pg_temp.id('t'), gen_random_uuid(), pg_temp.items('W', -1), pg_temp.pay('cash_usd', 1)) $$,
  '23514', null, 'Negative quantities are rejected');
select throws_ok(
  $$ select public.create_sale(pg_temp.id('t'), gen_random_uuid(), '[{"product_id":"nope","qty":1}]', pg_temp.pay('cash_usd', 1)) $$,
  '23514', null, 'Malformed items are rejected with a clear error');

-- Sale 3: ice (from stock) with mixed payment Bs + USD and change in Bs.
select lives_ok(
  $$ select public.create_sale(pg_temp.id('t'), pg_temp.id('s3'), pg_temp.items('I', 1),
       jsonb_build_array(jsonb_build_object('method', 'cash_ves', 'amount', 50),
                         jsonb_build_object('method', 'cash_usd', 'amount', 1)),
       0, 70) $$,
  'Mixed payment with change in Bs works');
select pg_temp.logout();

select is(pg_temp.stock('I'), 4.000, 'Selling ice takes it from stock');
select is(pg_temp.filtered(), 112.000, 'Selling stocked ice does not take water again');

-- Sale 2: owner sells with their own account, mobile payment in Bs.
select pg_temp.login(pg_temp.id('owner'));
select lives_ok(
  $$ select public.create_sale(pg_temp.id('t'), pg_temp.id('s2'), pg_temp.items('W', 1),
       pg_temp.pay('mobile_payment', 100, '123456')) $$,
  'Owner can sell with their own account');
select pg_temp.logout();

select results_eq(
  $$ select verification, amount_usd from public.sale_payments where sale_id = pg_temp.id('s2') $$,
  $$ values ('pending'::text, 1.0000::numeric(12,4)) $$,
  'Mobile payment waits for verification and converts Bs to USD');
select is(pg_temp.filtered(), 93.000, 'Third refill leaves 93 L filtered');

-- ---------------------------------------------------------------------
-- Insufficient stock / water: warn vs block
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('seller'));
select is(
  (public.create_sale(pg_temp.id('t'), pg_temp.id('s4'), pg_temp.items('C', 3), pg_temp.pay('cash_usd', 0.75)) ->> 'stock_warning')::boolean,
  true, 'Warn mode: selling more caps than in stock warns');
select pg_temp.logout();
select is(pg_temp.stock('C'), -1.000, 'Warn mode lets stock go negative so the gap is visible');

update public.tenants set settings = '{"inventory": {"on_insufficient": "block"}}' where id = pg_temp.id('t');

select pg_temp.login(pg_temp.id('seller'));
select throws_ok(
  $$ select public.create_sale(pg_temp.id('t'), gen_random_uuid(), pg_temp.items('C', 1), pg_temp.pay('cash_usd', 0.25)) $$,
  '23514', null, 'Block mode: no sale without stock');
select throws_ok(
  $$ select public.create_sale(pg_temp.id('t'), gen_random_uuid(), pg_temp.items('W', 5), pg_temp.pay('cash_usd', 5)) $$,
  '23514', null, 'Block mode: no refill without enough filtered water');
select pg_temp.logout();

select throws_ok(
  $$ update public.tenants set settings = '{"inventory": {"on_insufficient": "maybe"}}' where id = pg_temp.id('t') $$,
  '23514', null, 'Invalid settings are rejected by the database');

-- Warn mode + 10 % refill loss.
update public.tenants set settings = '{"inventory": {"on_insufficient": "warn"}, "water": {"refill_loss_pct": 10}}'
where id = pg_temp.id('t');

select pg_temp.login(pg_temp.id('seller'));
select is(
  (public.create_sale(pg_temp.id('t'), pg_temp.id('s5'), pg_temp.items('W', 5), pg_temp.pay('cash_usd', 5)) ->> 'stock_warning')::boolean,
  true, 'Warn mode: refill sale goes through with a warning');
select pg_temp.logout();

select is((select liters from public.sale_items where sale_id = pg_temp.id('s5')), 104.500, 'Refill loss of 10 % is applied (5 x 19 L x 1.1)');
select is(pg_temp.filtered(), -11.500, 'Shortfall shows as negative filtered water');

-- ---------------------------------------------------------------------
-- Voids
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('seller'));
select throws_ok($$ select public.void_sale(pg_temp.id('s5'), 'Me equivoqué') $$, '42501', null, 'A seller cannot void sales');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('owner'));
select throws_ok($$ select public.void_sale(pg_temp.id('s5'), 'no') $$, '23514', null, 'A void needs a real reason');
select lives_ok($$ select public.void_sale(pg_temp.id('s5'), 'Cliente devolvió los botellones') $$, 'Owner voids a sale');
select lives_ok($$ select public.void_sale(pg_temp.id('s4'), 'Tapas defectuosas') $$, 'Owner voids the caps sale');
select throws_ok($$ select public.void_sale(pg_temp.id('s5'), 'Otra vez') $$, '23514', null, 'A sale cannot be voided twice');
select pg_temp.logout();

select is(pg_temp.filtered(), 93.000, 'Void returns the water');
select results_eq(
  $$ select level_l from public.tanks where id in (pg_temp.id('F1'), pg_temp.id('F2')) order by name $$,
  $$ values (43.000::numeric(12,3)), (50.000::numeric(12,3)) $$,
  'Void returns the water to the same tanks it came from');
select is(pg_temp.stock('C'), 2.000, 'Void returns the stock');
select results_eq(
  $$ select status, voided_by from public.sales where id = pg_temp.id('s5') $$,
  $$ values ('voided'::text, pg_temp.id('owner')) $$,
  'Voided sale keeps who voided it');
select throws_ok($$ delete from public.sales where id = pg_temp.id('s5') $$, '42501', null,
  'Sales cannot be deleted, not even by the database owner');

-- ---------------------------------------------------------------------
-- Water operations and ice production
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('seller'));
select lives_ok($$ select public.record_cistern_fill(pg_temp.id('R1'), 300) $$, 'Cistern fills a raw tank');
select throws_ok($$ select public.record_cistern_fill(pg_temp.id('R1'), 300) $$, '23514', null, 'A tank cannot overflow');
select throws_ok($$ select public.record_cistern_fill(pg_temp.id('F1'), 10) $$, '23514', null, 'The cistern never fills filtered tanks');
select lives_ok($$ select public.record_filtration(pg_temp.id('R1'), pg_temp.id('F2'), 200) $$, 'Filtration moves raw to filtered');
select lives_ok($$ select public.record_production(pg_temp.id('I'), 10) $$, 'Ice batch is produced');
select throws_ok($$ select public.record_production(pg_temp.id('W'), 10) $$, '23514', null, 'Refills are not produced in batches');
select throws_ok($$ select public.adjust_tank_level(pg_temp.id('F1'), 10, 'medido') $$, '42501', null, 'Only owner/admin adjust tank levels');
select pg_temp.logout();

select is(pg_temp.level('R1'), 600.000, 'Raw tank: 500 + 300 - 200');
select is(pg_temp.filtered(), 283.000, 'Filtered: 93 + 200 filtered - 10 L of ice');
select is(pg_temp.stock('I'), 14.000, 'Ice stock: 4 + 10 produced');

-- ---------------------------------------------------------------------
-- Visibility and direct-write protection
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('seller'));
select is((select count(*)::int from public.sales), 4, 'Seller sees only their own sales');
select throws_ok($$ update public.products set stock_qty = 999 where id = pg_temp.id('I') $$, '42501', null,
  'Stock cannot be edited directly');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('station'));
select is((select count(*)::int from public.sales), 1, 'Station sees only what it recorded');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('owner2'));
select is((select count(*)::int from public.sales), 0, 'Another company sees no sales');
select throws_ok($$ select public.get_sale_note(pg_temp.id('s1')) $$, '42501', null, 'Another company cannot open the note');
select pg_temp.logout();

-- ---------------------------------------------------------------------
-- Public signed note (QR) — works without signing in
-- ---------------------------------------------------------------------
set local role anon;
select is(
  (public.get_public_note(pg_temp.id('s1'), pg_temp.val('s1')::jsonb ->> 'signature') ->> 'number')::int,
  1, 'Signed link opens the note without signing in');
select is(public.get_public_note(pg_temp.id('s1'), repeat('0', 24)), null, 'A wrong signature shows nothing');
reset role;

select * from finish();
rollback;
