-- Web orders, dispatch, delivery (sale + bottles) and repurchase reminders.
-- Run with: npm run test:db
begin;

create extension if not exists pgtap with schema extensions;

select plan(49);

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
grant select, insert, update on ids, vals to authenticated, anon;

create function pg_temp.id(p_k text) returns uuid language sql stable as $$ select v from ids where k = p_k $$;
create function pg_temp.val(p_k text) returns text language sql stable as $$ select v from vals where k = p_k $$;
create function pg_temp.items(p_k text, p_qty int) returns jsonb language sql stable as
  $$ select jsonb_build_array(jsonb_build_object('product_id', pg_temp.id(p_k), 'qty', p_qty)) $$;
create function pg_temp.web(p_phone text, p_items jsonb) returns jsonb language sql as $$
  select public.place_web_order('ped-test', p_phone, 'María Pérez', 'Calle 1, casa 2, Naguanagua',
    pg_temp.id('zone'), pg_temp.id('slot'), pg_temp.val('today')::date, p_items, 'cash_usd', null)
$$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- ---------------------------------------------------------------------
-- Fixture
-- ---------------------------------------------------------------------
insert into ids values
  ('owner',   pg_temp.new_user('po@t.test', 'Pedro Dueño')),
  ('driver',  pg_temp.new_user('pd@t.test', 'Diego Chofer')),
  ('seller',  pg_temp.new_user('ps@t.test', 'Sara Vendedora')),
  ('owner2',  pg_temp.new_user('po2@t.test', 'Otro')),
  ('t',  gen_random_uuid()),
  ('t2', gen_random_uuid()),
  ('W',  gen_random_uuid()),
  ('X',  gen_random_uuid());

insert into public.tenants (id, name, slug, phone) values
  (pg_temp.id('t'), 'Pedidos Test', 'ped-test', '+584120000001'),
  (pg_temp.id('t2'), 'Otra', 'otra-ped', null);
insert into public.tenant_modules (tenant_id, module_code)
select t, code from public.modules, unnest(array[pg_temp.id('t'), pg_temp.id('t2')]) t where tier in ('base', 'pro');
insert into public.tenant_members (tenant_id, user_id, role, can_dispatch) values
  (pg_temp.id('t'), pg_temp.id('owner'), 'owner', false),
  (pg_temp.id('t'), pg_temp.id('driver'), 'seller', true),
  (pg_temp.id('t'), pg_temp.id('seller'), 'seller', false),
  (pg_temp.id('t2'), pg_temp.id('owner2'), 'owner', false);
insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source)
values (pg_temp.id('t'), private.tenant_today(pg_temp.id('t')), 100, 'bcv');
insert into public.products (id, tenant_id, name, price_usd, web_enabled) values
  (pg_temp.id('W'), pg_temp.id('t'), 'Recarga 19 L', 1.50, true),
  (pg_temp.id('X'), pg_temp.id('t'), 'Solo en planta', 9.00, false);

insert into ids select 'zone', id from public.delivery_zones where tenant_id = pg_temp.id('t') and name = 'Naguanagua';
insert into ids select 'slot', id from public.delivery_slots where tenant_id = pg_temp.id('t') and name = 'Mañana';
insert into ids select 'moto', id from public.cash_registers where tenant_id = pg_temp.id('t');
insert into vals values ('today', private.tenant_today(pg_temp.id('t'))::text);

-- ---------------------------------------------------------------------
-- 1. Defaults and catalog (anonymous)
-- ---------------------------------------------------------------------
select is((select count(*)::int from public.delivery_slots where tenant_id = pg_temp.id('t')), 2,
  'New companies get the morning and afternoon slots');
select is((select count(*)::int from public.message_templates where tenant_id = pg_temp.id('t')), 4,
  'New companies get the four WhatsApp templates');
select is(private.normalize_phone('0412-123.45 67'), '584121234567', 'Phones are normalized to 58 + 10 digits');
select is(private.normalize_phone('02121234567'), null, 'Landlines are rejected');

set local role anon;
select is(jsonb_array_length(public.get_web_catalog('ped-test') -> 'products'), 1,
  'The portal only lists products enabled for the web');
select is((public.get_web_catalog('ped-test') ->> 'rate_ves')::numeric, 100::numeric, 'The portal shows the rate');
select is(public.get_web_catalog('no-existe'), null, 'Unknown companies return nothing');
select throws_ok('select 1 from public.orders', '42501', null, 'Anonymous visitors cannot read orders');
select throws_ok('select 1 from public.customers', '42501', null, 'Anonymous visitors cannot read customers');

-- ---------------------------------------------------------------------
-- 2. Placing web orders
-- ---------------------------------------------------------------------
insert into vals select 'o1', pg_temp.web('0412 123 4567', pg_temp.items('W', 2))::text;
select is((pg_temp.val('o1')::jsonb ->> 'number')::int, 1, 'Web order gets number 1');
select is((pg_temp.val('o1')::jsonb ->> 'total_usd')::numeric, 3.00, 'Total is computed on the server');
select is((public.get_public_order((pg_temp.val('o1')::jsonb ->> 'id')::uuid, pg_temp.val('o1')::jsonb ->> 'signature') ->> 'status'),
  'new', 'Signed tracking link shows the order status');
select is(public.get_public_order((pg_temp.val('o1')::jsonb ->> 'id')::uuid, repeat('a', 24)), null,
  'A forged tracking link shows nothing');

select throws_ok($$ select pg_temp.web('12345', pg_temp.items('W', 1)) $$, '23514', null, 'Invalid phone is rejected');
select throws_ok($$ select pg_temp.web('04121234568', pg_temp.items('X', 1)) $$, '23514', null,
  'Products not offered on the web cannot be ordered');
select throws_ok($$ select pg_temp.web('04121234568', pg_temp.items('W', 99)) $$, '23514', null,
  'Quantities above 50 are rejected');
select throws_ok(
  $$ select public.place_web_order('ped-test', '04121234568', 'Ana', 'Calle 1, casa 2', pg_temp.id('zone'),
       pg_temp.id('slot'), pg_temp.val('today')::date + 30, pg_temp.items('W', 1)) $$,
  '23514', null, 'Delivery date must be within 7 days');

select lives_ok($$ select pg_temp.web('04121234567', pg_temp.items('W', 1)) $$, 'Second order from the same phone');
select lives_ok($$ select pg_temp.web('04121234567', pg_temp.items('W', 1)) $$, 'Third order from the same phone');
select throws_ok($$ select pg_temp.web('04121234567', pg_temp.items('W', 1)) $$, '23514', null,
  'Fourth order in one hour is blocked (limit 3 per phone)');
reset role;

select is((select count(*)::int from public.customers where tenant_id = pg_temp.id('t')), 1,
  'Repeated phone reuses the same customer');

-- ---------------------------------------------------------------------
-- 3. Dispatch
-- ---------------------------------------------------------------------
insert into ids select 'o1', (pg_temp.val('o1')::jsonb ->> 'id')::uuid;

select pg_temp.login(pg_temp.id('seller'));
select is_empty('select 1 from public.orders', 'A seller without delivery permission sees no orders');
select throws_ok($$ select public.update_order(pg_temp.id('o1'), 'confirmed') $$, '42501', null,
  'A seller cannot confirm orders');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('owner'));
select throws_ok($$ select public.update_order(pg_temp.id('o1'), 'confirmed', pg_temp.id('seller')) $$, '23514', null,
  'Only people allowed to deliver can be assigned');
select lives_ok($$ select public.update_order(pg_temp.id('o1'), 'confirmed', pg_temp.id('driver')) $$,
  'Owner confirms and assigns the driver');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('driver'));
select is((select count(*)::int from public.orders), 1, 'The driver sees only the order assigned to them');
select lives_ok($$ select public.update_order(pg_temp.id('o1'), 'dispatched') $$, 'Driver marks it on the way');

-- ---------------------------------------------------------------------
-- 4. Delivery = sale in the driver's shift + bottles
-- ---------------------------------------------------------------------
select throws_ok(
  $$ select public.deliver_order(pg_temp.id('o1'), '[{"method":"cash_usd","amount":3}]', 0, 0, pg_temp.id('moto'), 2, 1) $$,
  '23514', null, 'Delivery needs an open shift on the driver''s register');
select lives_ok($$ select public.open_shift(pg_temp.id('t'), pg_temp.id('moto'), 0, 0) $$, 'Driver opens a shift');
select throws_ok(
  $$ select public.deliver_order(pg_temp.id('o1'), '[{"method":"cash_usd","amount":3}]', 0, 0, pg_temp.id('moto'), -1, 0) $$,
  '23514', null, 'Bottle counts cannot be negative');
select lives_ok(
  $$ select public.deliver_order(pg_temp.id('o1'), '[{"method":"cash_usd","amount":5}]', 2, 0, pg_temp.id('moto'), 2, 1) $$,
  'Driver delivers and charges $5 with $2 change');
select is(
  (public.deliver_order(pg_temp.id('o1'), '[]', 0, 0, pg_temp.id('moto'), 0, 0) ->> 'duplicate')::boolean, true,
  'A retried delivery does not create a second sale');
select pg_temp.logout();

select results_eq(
  $$ select s.seller_id, s.total_usd, s.shift_id is not null, s.customer_phone from public.sales s where s.id = pg_temp.id('o1') $$,
  $$ values (pg_temp.id('driver'), 3.00::numeric(12,2), true, '584121234567'::text) $$,
  'The sale belongs to the driver, inside their shift, with the customer phone');
select is((select status from public.orders where id = pg_temp.id('o1')), 'delivered', 'Order is delivered');
select results_eq(
  $$ select bottles_held, orders_count from public.customers where tenant_id = pg_temp.id('t') $$,
  $$ values (1, 1) $$,
  'Customer now holds 1 of our bottles (2 left, 1 collected)');

-- ---------------------------------------------------------------------
-- 5. Cancel and reminders
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('owner'));
select throws_ok($$ select public.cancel_order(pg_temp.id('o1'), 'Ya no') $$, '23514', null,
  'A delivered order cannot be cancelled');
select throws_ok($$ update public.orders set status = 'cancelled' where tenant_id = pg_temp.id('t') $$, '42501', null,
  'Orders cannot be edited directly, only through RPCs');
select pg_temp.logout();

update public.orders set status = 'cancelled', cancelled_at = now(), cancel_reason = 'limpieza'
where tenant_id = pg_temp.id('t') and status = 'new';
update public.customers set last_order_at = now() - interval '8 days' where tenant_id = pg_temp.id('t');

select pg_temp.login(pg_temp.id('owner'));
select is(jsonb_array_length(public.get_due_reminders(pg_temp.id('t'))), 1, 'A customer with 8 days since the last order is due');
select lives_ok($$ select public.mark_reminded(id) from public.customers where tenant_id = pg_temp.id('t') $$,
  'Owner marks the reminder as sent');
select is(jsonb_array_length(public.get_due_reminders(pg_temp.id('t'))), 0, 'A reminded customer is not listed again');
select pg_temp.logout();

-- ---------------------------------------------------------------------
-- 6. Deleting cancelled orders (orders 2 and 3 are cancelled above)
-- ---------------------------------------------------------------------
insert into ids select 'o2', id from public.orders where tenant_id = pg_temp.id('t') and number = 2;
insert into ids select 'o3', id from public.orders where tenant_id = pg_temp.id('t') and number = 3;
insert into public.order_payment_reports (tenant_id, order_id, method, amount, currency, reference)
values (pg_temp.id('t'), pg_temp.id('o3'), 'mobile_payment', 150, 'VES', '123456');

select pg_temp.login(pg_temp.id('seller'));
select throws_ok($$ select public.delete_cancelled_order(pg_temp.id('o2')) $$, '42501', null, 'A seller cannot delete orders');
select pg_temp.logout();
select pg_temp.login(pg_temp.id('owner2'));
select throws_ok($$ select public.delete_cancelled_order(pg_temp.id('o2')) $$, '42501', null,
  'The owner of another company cannot delete the order');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('owner'));
select throws_ok($$ select public.delete_cancelled_order(pg_temp.id('o1')) $$, '23514', null, 'A delivered order is never deleted');
select throws_ok($$ select public.delete_cancelled_order(pg_temp.id('o3')) $$, '23514', null,
  'A cancelled order with a reported payment is kept');
select throws_ok($$ delete from public.orders where id = pg_temp.id('o2') $$, '42501', null, 'Orders cannot be deleted directly');
select lives_ok($$ select public.delete_cancelled_order(pg_temp.id('o2')) $$, 'The owner deletes a cancelled order');
select pg_temp.logout();

select ok(
  not exists (select 1 from public.orders where id = pg_temp.id('o2'))
  and not exists (select 1 from public.order_items where order_id = pg_temp.id('o2')),
  'The order and its items are gone');
select ok(
  exists (select 1 from public.audit_log where table_name = 'orders' and action = 'DELETE'
          and record_id = pg_temp.id('o2')::text and actor_id = pg_temp.id('owner')
          and jsonb_array_length(old_data -> 'items') = 1),
  'The deletion is audited with its items and author');
select throws_ok($$ delete from public.orders where id = pg_temp.id('o3') $$, '42501', null,
  'The purge flag is off again after the deletion');

select * from finish();
rollback;
