-- Price and fulfillment snapshots, customer isolation and financial adjustments.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);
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
create function pg_temp.line(p_product text, p_qty numeric, p_price numeric) returns jsonb language sql stable as
  $$ select jsonb_build_array(jsonb_build_object('product_id', pg_temp.id(p_product), 'qty', p_qty, 'unit_price_usd', p_price)) $$;
create function pg_temp.pay(p_method text, p_amount numeric) returns jsonb language sql immutable as
  $$ select jsonb_build_array(jsonb_build_object('method', p_method, 'amount', p_amount)) $$;
create function pg_temp.yesterday() returns date language sql stable as
  $$ select pg_temp.val('yesterday')::date $$;
grant execute on all functions in schema pg_temp to authenticated;

-- ---------------------------------------------------------------------
-- Fixture: yesterday's rate was 100, today's is 120. Stock mode "block".
-- ---------------------------------------------------------------------
insert into ids values
  ('owner',   pg_temp.new_user('oo@plant-operations.test', 'Olga Dueña')),
  ('seller',  pg_temp.new_user('os@plant-operations.test', 'Omar Vendedor')),
  ('station', pg_temp.new_user('ol@plant-operations.test', 'Laptop')),
  ('owner2',  pg_temp.new_user('oo2@plant-operations.test', 'Otra')),
  ('t',  gen_random_uuid()),
  ('t2', gen_random_uuid()),
  ('W',  gen_random_uuid()),
  ('B',  gen_random_uuid()),
  ('s1', gen_random_uuid()),
  ('s2', gen_random_uuid());

insert into public.tenants (id, name, slug, settings) values
  (pg_temp.id('t'), 'Online POS Test', 'plant-operations', '{"inventory":{"on_insufficient":"block"}}'),
  (pg_temp.id('t2'), 'Otra Planta', 'plant-operations-other', '{}');
insert into vals values ('yesterday', (private.tenant_today(pg_temp.id('t')) - 1)::text);
insert into public.tenant_modules (tenant_id, module_code)
select t, code from public.modules, unnest(array[pg_temp.id('t'), pg_temp.id('t2')]) t;
insert into public.tenant_members (tenant_id, user_id, role) values
  (pg_temp.id('t'), pg_temp.id('owner'), 'owner'),
  (pg_temp.id('t'), pg_temp.id('seller'), 'seller'),
  (pg_temp.id('t'), pg_temp.id('station'), 'station'),
  (pg_temp.id('t2'), pg_temp.id('owner2'), 'owner');
update public.tenant_members set pin_hash = extensions.crypt('5826', extensions.gen_salt('bf', 4))
where user_id = pg_temp.id('seller');

insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source) values
  (pg_temp.id('t'), pg_temp.yesterday(), 100, 'bcv'),
  (pg_temp.id('t'), pg_temp.yesterday() + 1, 120, 'bcv');
insert into public.products (id, tenant_id, name, price_usd, stock_mode, stock_qty) values
  (pg_temp.id('W'), pg_temp.id('t'), 'Recarga', 1.00, 'none', 0),
  (pg_temp.id('B'), pg_temp.id('t'), 'Botellón', 2.00, 'units', 1);
insert into ids select 'reg', id from public.cash_registers where tenant_id = pg_temp.id('t');

select pg_temp.login(pg_temp.id('seller'));
insert into ids select 'shift', public.open_shift(pg_temp.id('t'), pg_temp.id('reg'), 0, 0);
select pg_temp.logout();


update public.products set delivery_price_usd = 3, wholesale_price_usd = 0.70, web_enabled = true
where id = pg_temp.id('W');
update public.products set delivery_price_usd = 9 where id = pg_temp.id('B');
insert into ids values ('adjust', gen_random_uuid()), ('adjust2', gen_random_uuid());
insert into ids select 'slot', id from public.delivery_slots where tenant_id = pg_temp.id('t') and is_active order by sort_order limit 1;

select pg_temp.login(pg_temp.id('owner'));
insert into ids select 'contact', public.create_customer(pg_temp.id('t'), '04121234561', 'Cliente Operación');
select lives_ok(
  $$ select public.save_customer_document(pg_temp.id('contact'), 'v-12.345.678') $$,
  'Owner can save a tenant customer document');
select is(
  (select identity_document from public.customers where id = pg_temp.id('contact')), 'V12345678',
  'Customer document is normalized');
insert into ids select 'contact2', public.create_customer(pg_temp.id('t'), '04121234562', 'Otro Cliente');
select throws_ok(
  $$ select public.save_customer_document(pg_temp.id('contact2'), '12345678') $$,
  '23505', null, 'Document is unique within the same company');

insert into ids
select 'order', (public.create_staff_order(pg_temp.id('t'), '04121234561', 'Cliente Operación', 'Calle de prueba',
  null, pg_temp.id('slot'), pg_temp.yesterday() + 1,
  jsonb_build_array(
    jsonb_build_object('product_id', pg_temp.id('W'), 'qty', 1, 'fulfillment', 'delivery'),
    jsonb_build_object('product_id', pg_temp.id('B'), 'qty', 1, 'fulfillment', 'pickup')
  )) ->> 'id')::uuid;
select is(
  (select count(*)::integer from public.order_items where order_id = pg_temp.id('order') and fulfillment = 'delivery'),
  1, 'Only the delivery line belongs in the packing list');
select is(
  (select total_usd from public.orders where id = pg_temp.id('order')), 5::numeric,
  'Pickup uses plant price and delivery uses the configured price');
select is(
  (public.get_web_catalog('plant-operations') -> 'products' -> 0 ->> 'price_usd')::numeric, 3::numeric,
  'Portal quotes delivery price');

select lives_ok(
  $$ select public.create_sale(pg_temp.id('t'), pg_temp.id('s1'),
     jsonb_build_array(jsonb_build_object('product_id', pg_temp.id('W'), 'qty', 1, 'price_mode', 'wholesale', 'unit_price_usd', 0.01)),
     pg_temp.pay('cash_usd', 0.70), 0, 0, null, null, null, pg_temp.id('reg')) $$,
  'Sale uses the configured wholesale price and ignores a client-supplied amount');
select is(
  (select price_mode from public.sale_items where sale_id = pg_temp.id('s1')), 'wholesale',
  'Price mode is stored with the sale line');

select lives_ok(
  $$ select public.create_sale(pg_temp.id('t'), pg_temp.id('s2'),
     jsonb_build_array(jsonb_build_object('product_id', pg_temp.id('W'), 'qty', 1, 'price_mode', 'delivery',
       'fulfillment', 'delivery', 'dispatch_details', jsonb_build_object('address', 'Avenida despacho 10', 'slot_id', pg_temp.id('slot')))),
     pg_temp.pay('cash_usd', 3), 0, 0, null, 'Cliente Operación', '04121234561', pg_temp.id('reg')) $$,
  'POS creates a paid dispatch in the same transaction as the sale');
insert into ids select 'paid_order', id from public.orders where sale_id = pg_temp.id('s2');
select is(private.order_payment_status(pg_temp.id('paid_order')), 'paid', 'The linked order shows as paid');
select lives_ok(
  $$ select public.deliver_order(pg_temp.id('paid_order'), '[]', 0, 0, null, 0, 0) $$,
  'A prepaid dispatch closes without a new charge or open delivery shift');
select is(
  (select count(*)::int from public.sales where id in (pg_temp.id('s2'), pg_temp.id('paid_order'))), 1,
  'Paid delivery did not create a second sale');

update public.products set delivery_price_usd = 7 where id = pg_temp.id('W');
select lives_ok(
  $$ select public.deliver_order(pg_temp.id('order'), pg_temp.pay('cash_usd', 5), 0, 0, pg_temp.id('reg'), 0, 0) $$,
  'Order checkout uses the original snapshot after a price change');
select is((select total_usd from public.sales where id = pg_temp.id('order')), 5::numeric, 'Checkout retains the original order price');

select lives_ok(
  $$ select public.record_cash_adjustment(pg_temp.id('adjust'), pg_temp.id('shift'), 'cash_ves', 100, 'card', 110, 'Traspaso de prueba') $$,
  'Owner can record both legs of a shift adjustment');
select lives_ok(
  $$ select public.record_cash_adjustment(pg_temp.id('adjust'), pg_temp.id('shift'), 'cash_ves', 100, 'card', 110, 'Traspaso de prueba') $$,
  'Retry of the same adjustment is safe');
select public.close_shift(pg_temp.id('shift'), 8.70, 0, 110, 0, 0);
select results_eq(
  $$ select expected_cash_ves::numeric, expected_card_ves::numeric from public.cash_shifts where id = pg_temp.id('shift') $$,
  $$ values (-100::numeric, 110::numeric) $$, 'Blind close includes both adjustment legs exactly once');
select throws_ok(
  $$ select public.record_cash_adjustment(pg_temp.id('adjust2'), pg_temp.id('shift'), null, null, 'cash_ves', 1, 'Ajuste tardío') $$,
  '23514', null, 'A closed shift cannot be adjusted in place');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('owner2'));
select is((select count(*)::int from public.customers where identity_document = 'V12345678'), 0, 'Another company cannot look up the document');
select throws_ok(
  $$ select public.record_cash_adjustment(pg_temp.id('adjust2'), pg_temp.id('shift'), null, null, 'cash_ves', 1, 'Ajuste ajeno') $$,
  '42501', null, 'Another company cannot post a financial adjustment');
select pg_temp.logout();

select * from finish();
rollback;
