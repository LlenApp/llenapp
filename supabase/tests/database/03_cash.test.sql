-- Cash control tests: shifts, blind close, expected vs counted, movements,
-- mobile payment verification and the sales report.
-- Run with: npm run test:db
begin;

create extension if not exists pgtap with schema extensions;

select plan(54);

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
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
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

create function pg_temp.id(p_k text) returns uuid language sql stable as $$ select v from ids where k = p_k $$;
create function pg_temp.val(p_k text) returns text language sql stable as $$ select v from vals where k = p_k $$;
create function pg_temp.sell(p_product text, p_qty numeric, p_payments jsonb,
                             p_change_usd numeric default 0, p_change_ves numeric default 0,
                             p_token text default null, p_sale uuid default gen_random_uuid())
returns jsonb language sql as $$
  select public.create_sale(pg_temp.id('t'), p_sale,
    jsonb_build_array(jsonb_build_object('product_id', pg_temp.id(p_product), 'qty', p_qty)),
    p_payments, p_change_usd, p_change_ves, p_token, null, null, pg_temp.id('reg'))
$$;
create function pg_temp.pay(p_method text, p_amount numeric, p_ref text default null) returns jsonb
  language sql immutable as
  $$ select jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('method', p_method, 'amount', p_amount, 'reference', p_ref))) $$;

grant execute on all functions in schema pg_temp to authenticated;

-- ---------------------------------------------------------------------
-- Fixture
-- ---------------------------------------------------------------------
insert into ids values
  ('owner',   pg_temp.new_user('co@t.test', 'Carla Dueña')),
  ('seller',  pg_temp.new_user('cs@t.test', 'Saúl Vendedor')),
  ('station', pg_temp.new_user('cd@t.test', 'Laptop')),
  ('owner2',  pg_temp.new_user('co2@t.test', 'Otro')),
  ('t',  gen_random_uuid()),
  ('t2', gen_random_uuid()),
  ('W',  gen_random_uuid()),
  ('B',  gen_random_uuid()),
  ('saleF', gen_random_uuid());

insert into public.tenants (id, name, slug) values
  (pg_temp.id('t'), 'Caja Test', 'caja-test'),
  (pg_temp.id('t2'), 'Otra Caja', 'otra-caja');
insert into public.tenant_modules (tenant_id, module_code)
select t, code from public.modules, unnest(array[pg_temp.id('t'), pg_temp.id('t2')]) t where tier = 'base';
insert into public.tenant_members (tenant_id, user_id, role) values
  (pg_temp.id('t'), pg_temp.id('owner'), 'owner'),
  (pg_temp.id('t'), pg_temp.id('seller'), 'seller'),
  (pg_temp.id('t'), pg_temp.id('station'), 'station'),
  (pg_temp.id('t2'), pg_temp.id('owner2'), 'owner');
update public.tenant_members set pin_hash = extensions.crypt('5826', extensions.gen_salt('bf', 4))
where user_id = pg_temp.id('seller');

insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source)
values (pg_temp.id('t'), private.tenant_today(pg_temp.id('t')), 100, 'bcv');
insert into public.products (id, tenant_id, name, price_usd, stock_mode, stock_qty) values
  (pg_temp.id('W'), pg_temp.id('t'), 'Recarga', 1.00, 'none', 0),
  (pg_temp.id('B'), pg_temp.id('t'), 'Botellón', 2.00, 'units', 10);

-- ---------------------------------------------------------------------
-- 1. Default register
-- ---------------------------------------------------------------------
insert into ids select 'reg', id from public.cash_registers where tenant_id = pg_temp.id('t');
select is(
  (select name from public.cash_registers where id = pg_temp.id('reg')),
  'Caja principal', 'Every new company gets a "Caja principal" register');

-- ---------------------------------------------------------------------
-- 2. No sales without an open shift
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('seller'));
select throws_ok($$ select pg_temp.sell('W', 1, pg_temp.pay('cash_usd', 1)) $$, '23514',
  'No hay un turno de caja abierto. Abre el turno antes de vender.', 'No sale without an open shift');
select throws_ok(
  $$ select public.create_sale(pg_temp.id('t'), gen_random_uuid(),
       jsonb_build_array(jsonb_build_object('product_id', pg_temp.id('W'), 'qty', 1)), pg_temp.pay('cash_usd', 1)) $$,
  '23514', 'Elige la caja donde vas a cobrar', 'A sale must say which register it uses');

-- ---------------------------------------------------------------------
-- 3. Open shift
-- ---------------------------------------------------------------------
select throws_ok($$ select public.open_shift(pg_temp.id('t'), pg_temp.id('reg'), -1, 0) $$, '23514', null,
  'Opening float cannot be negative');
insert into ids select 'shift', public.open_shift(pg_temp.id('t'), pg_temp.id('reg'), 10, 500);
select isnt(pg_temp.id('shift'), null, 'Seller opens a shift with $10 and Bs 500');
select throws_ok($$ select public.open_shift(pg_temp.id('t'), pg_temp.id('reg'), 0, 0) $$, '23505', null,
  'Only one open shift per register');
select is_empty('select 1 from public.cash_shifts', 'Cashiers cannot read shifts directly (blind count)');
select is(public.pos_current_shift(pg_temp.id('t'), pg_temp.id('reg')) ->> 'opened_by', 'Saúl Vendedor',
  'POS sees who opened the shift');
select ok(not (public.pos_current_shift(pg_temp.id('t'), pg_temp.id('reg')) ? 'expected_cash_usd'),
  'POS view never includes expected amounts');

-- ---------------------------------------------------------------------
-- 4. Sales in the shift (all payment methods)
-- ---------------------------------------------------------------------
select lives_ok($$ select pg_temp.sell('W', 2, pg_temp.pay('cash_usd', 5), 3, 0) $$, 'Sale A: cash $5, change $3');
select lives_ok($$ select pg_temp.sell('B', 1, pg_temp.pay('cash_ves', 300), 0, 100) $$, 'Sale B: cash Bs 300, change Bs 100');
select lives_ok($$ select pg_temp.sell('W', 1, pg_temp.pay('mobile_payment', 100, '123456')) $$, 'Sale C: mobile Bs 100');
select lives_ok($$ select pg_temp.sell('B', 1, pg_temp.pay('card', 200)) $$, 'Sale D: card Bs 200');
select lives_ok($$ select pg_temp.sell('W', 1, pg_temp.pay('usdt', 1)) $$, 'Sale E: USDT 1');
select lives_ok($$ select pg_temp.sell('W', 1, pg_temp.pay('cash_usd', 1), 0, 0, null, pg_temp.id('saleF')) $$,
  'Sale F: cash $1 (voided later)');

-- Cash movements
select lives_ok($$ select public.add_cash_movement(pg_temp.id('shift'), 'expense', 'USD', 2, 'Pago cisterna') $$,
  'Expense of $2 is recorded');
select lives_ok($$ select public.add_cash_movement(pg_temp.id('shift'), 'deposit', 'VES', 50, 'Sencillo') $$,
  'Deposit of Bs 50 is recorded');
select lives_ok($$ select public.add_cash_movement(pg_temp.id('shift'), 'withdrawal', 'VES', 100, 'Retiro dueño') $$,
  'Withdrawal of Bs 100 is recorded');
select throws_ok($$ select public.add_cash_movement(pg_temp.id('shift'), 'expense', 'USD', 1, 'x') $$, '23514', null,
  'A movement needs a reason');
select pg_temp.logout();

-- Station + PIN sells into the same shift.
select pg_temp.login(pg_temp.id('station'));

select ok(not has_function_privilege('anon', 'public.get_pos_bootstrap(uuid)', 'EXECUTE'),
  'POS bootstrap is unavailable to anonymous callers');
insert into vals select 'pos-bootstrap', public.get_pos_bootstrap(pg_temp.id('t'))::text;
select is(pg_temp.val('pos-bootstrap')::jsonb #>> '{registers,0,shift,id}', pg_temp.id('shift')::text,
  'station can read the open shift while PIN is locked');
select is((pg_temp.val('pos-bootstrap')::jsonb #>> '{rate,rate_ves}')::numeric, 100::numeric,
  'bootstrap reuses the effective rate');
select is(jsonb_array_length(pg_temp.val('pos-bootstrap')::jsonb -> 'products'), 2,
  'bootstrap returns the active catalog');
select ok(not ((pg_temp.val('pos-bootstrap')::jsonb #> '{registers,0,shift}') ? 'expected_cash_usd'),
  'bootstrap protects blind cash closing');
select throws_ok($$ select public.get_pos_bootstrap(pg_temp.id('t2')) $$, '42501', null,
  'station cannot bootstrap a different tenant');
select throws_ok($$ select pg_temp.sell('W', 1, pg_temp.pay('cash_usd', 1)) $$, '42501', null,
  'bootstrap does not authorize a sale without a PIN');

insert into vals select 'token', public.pos_unlock(pg_temp.id('t'), '5826') ->> 'token';
select lives_ok($$ select pg_temp.sell('W', 1, pg_temp.pay('cash_ves', 100), 0, 0, pg_temp.val('token')) $$,
  'Sale G from the plant laptop with PIN goes into the open shift');
select pg_temp.logout();

select is((select count(*)::int from public.sales where shift_id = pg_temp.id('shift')), 7,
  'All sales are tied to the shift');

-- Owner voids sale F: it must not count in the expected cash.
select pg_temp.login(pg_temp.id('owner'));
select lives_ok($$ select public.void_sale(pg_temp.id('saleF'), 'Venta de prueba') $$, 'Owner voids sale F');
select pg_temp.logout();

-- ---------------------------------------------------------------------
-- 5. Blind close
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('seller'));
select throws_ok(
  $$ select public.close_shift(pg_temp.id('shift'), 9, 750, 200, 100, null) $$, '23514', null,
  'Every method must be counted (0 if none)');
select lives_ok(
  $$ select public.close_shift(pg_temp.id('shift'), 9, 750, 200, 100, 1, 'Faltó un dólar') $$,
  'Seller closes the shift with a blind count');
select throws_ok($$ select public.close_shift(pg_temp.id('shift'), 0, 0, 0, 0, 0) $$, '23514', null,
  'A shift cannot be closed twice');
select throws_ok($$ select pg_temp.sell('W', 1, pg_temp.pay('cash_usd', 1)) $$, '23514', null,
  'No sales after the shift is closed');
select throws_ok($$ select public.add_cash_movement(pg_temp.id('shift'), 'expense', 'USD', 1, 'Tarde') $$, '23514', null,
  'No movements after the shift is closed');
select pg_temp.logout();

-- Expected: cash $ = 10 + 5 - 3 - 2 = 10;  cash Bs = 500 + 300 + 100 - 100 + 50 - 100 = 750
select pg_temp.login(pg_temp.id('owner'));
select results_eq(
  $$ select expected_cash_usd, expected_cash_ves, expected_card_ves, expected_mobile_ves, expected_usdt, sales_count
     from public.cash_shifts where id = pg_temp.id('shift') $$,
  $$ values (10.00::numeric(12,2), 750.00::numeric(14,2), 200.00::numeric(14,2), 100.00::numeric(14,2), 1.00::numeric(12,2), 6) $$,
  'Expected amounts include float, change and movements, and skip voided sales');
select is(
  (select counted_cash_usd - expected_cash_usd from public.cash_shifts where id = pg_temp.id('shift')),
  -1.00::numeric, 'Owner sees the $1 shortage');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('owner2'));
select is_empty('select 1 from public.cash_shifts', 'Another company cannot see this shift');
select pg_temp.logout();

-- ---------------------------------------------------------------------
-- 6. Mobile payment verification
-- ---------------------------------------------------------------------
insert into vals select 'pay', id::text from public.sale_payments
where tenant_id = pg_temp.id('t') and method = 'mobile_payment';

select pg_temp.login(pg_temp.id('seller'));
select throws_ok($$ select public.verify_payment(pg_temp.val('pay')::bigint, true) $$, '42501', null,
  'A seller cannot verify payments');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('owner'));
select lives_ok($$ select public.verify_payment(pg_temp.val('pay')::bigint, true, 'Visto en el banco') $$,
  'Owner verifies the mobile payment');
select throws_ok($$ select public.verify_payment(pg_temp.val('pay')::bigint, false) $$, '23514', null,
  'A payment is reviewed only once');

-- ---------------------------------------------------------------------
-- 7. Sales report
-- ---------------------------------------------------------------------
insert into vals select 'report', public.get_sales_report(pg_temp.id('t'), private.tenant_today(pg_temp.id('t')),
  private.tenant_today(pg_temp.id('t')))::text;
select results_eq(
  $$ select (r -> 'totals' ->> 'sales')::int, (r -> 'totals' ->> 'voided')::int, (r -> 'totals' ->> 'usd')::numeric
     from (select pg_temp.val('report')::jsonb r) x $$,
  $$ values (6, 1, 9.00::numeric) $$,
  'Report counts completed sales, voided sales and the dollar total');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('seller'));
select throws_ok(
  $$ select public.get_sales_report(pg_temp.id('t'), current_date, current_date) $$, '42501', null,
  'A seller cannot see reports');
select pg_temp.logout();

-- Stock/level-only updates are not audited (they live in movement logs).
select is_empty(
  $$ select 1 from public.audit_log where table_name = 'products' and action = 'UPDATE'
       and tenant_id = pg_temp.id('t') $$,
  'Sales do not flood the audit log with stock changes');
select is((select stock_qty from public.products where id = pg_temp.id('B')), 8.000,
  'Stock still moves (2 botellones sold)');

select is(
  (select verification from public.sale_payments where id = pg_temp.val('pay')::bigint),
  'verified', 'Reconciliation records the approval in the payment ledger');
select is(
  (select count(*)::integer from public.audit_log
   where tenant_id = pg_temp.id('t') and table_name = 'cash_shifts'
     and action = 'UPDATE' and new_data ->> 'id' = pg_temp.id('shift')::text
     and old_data ->> 'status' = 'open' and new_data ->> 'status' = 'closed'),
  1, 'Reconciliation has exactly one auditable close transition');


select ok(not has_function_privilege('anon','public.get_panel_home_sdui(uuid)','EXECUTE'), 'anonymous cannot load owner dashboard');
select pg_temp.login(pg_temp.id('station'));
select throws_ok($$select public.get_panel_home_sdui(pg_temp.id('t'))$$,'42501',null,'station cannot load owner dashboard');
select pg_temp.logout();
select pg_temp.login(pg_temp.id('owner2'));
select throws_ok($$select public.get_panel_home_sdui(pg_temp.id('t'))$$,'42501',null,'another plant owner cannot load this dashboard');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('owner'));
insert into vals select 'home-sdui',public.get_panel_home_sdui(pg_temp.id('t'))::text;
select is(pg_temp.val('home-sdui')::jsonb->>'schemaVersion','1','dashboard renders versioned SDUI');
select is((select jsonb_array_length(s->'points') from jsonb_array_elements(pg_temp.val('home-sdui')::jsonb->'sections') s where s->>'type'='weekly_chart'),7,'weekly chart always includes seven points');
select is((select s->'points'->6->>'date' from jsonb_array_elements(pg_temp.val('home-sdui')::jsonb->'sections') s where s->>'type'='weekly_chart'),(now() at time zone 'America/Caracas')::date::text,'last chart point uses Caracas calendar');
select is((select (s->>'usd')::numeric from jsonb_array_elements(pg_temp.val('home-sdui')::jsonb->'sections') s where s->>'type'='kpi_grid'),
  (select coalesce(sum(total_usd),0) from public.sales where tenant_id=pg_temp.id('t') and status='completed'), 'today totals exclude voided sales');
select is(pg_temp.val('home-sdui')::jsonb->>'revision',public.get_panel_home_sdui(pg_temp.id('t'))->>'revision','identical dashboard state has stable revision');
select pg_temp.logout();

select * from finish();
rollback;
