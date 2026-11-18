-- Reported payments (proofs), prepaid deliveries and the customer database.
begin;

create extension if not exists pgtap with schema extensions;

select plan(20);

create function pg_temp.new_user(p_email text, p_name text) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data) values
    ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', p_email, jsonb_build_object('full_name', p_name));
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
grant select, insert on ids, vals to authenticated, service_role;
create function pg_temp.id(p_k text) returns uuid language sql stable as $$ select v from ids where k = p_k $$;
create function pg_temp.val(p_k text) returns text language sql stable as $$ select v from vals where k = p_k $$;
grant execute on all functions in schema pg_temp to authenticated, anon, service_role;

insert into ids values
  ('owner', pg_temp.new_user('po@p.test', 'Paula Dueña')), ('driver', pg_temp.new_user('pd@p.test', 'Dario Chofer')),
  ('seller', pg_temp.new_user('ps@p.test', 'Silvia')), ('t', gen_random_uuid()), ('W', gen_random_uuid());
insert into public.tenants (id, name, slug) values (pg_temp.id('t'), 'Pagos Test', 'pagos-test');
insert into public.tenant_modules (tenant_id, module_code) select pg_temp.id('t'), code from public.modules where tier in ('base', 'pro');
insert into public.tenant_members (tenant_id, user_id, role, can_dispatch) values
  (pg_temp.id('t'), pg_temp.id('owner'), 'owner', false), (pg_temp.id('t'), pg_temp.id('driver'), 'seller', true),
  (pg_temp.id('t'), pg_temp.id('seller'), 'seller', false);
insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source) values (pg_temp.id('t'), private.tenant_today(pg_temp.id('t')), 100, 'bcv');
insert into public.products (id, tenant_id, name, price_usd, web_enabled) values (pg_temp.id('W'), pg_temp.id('t'), 'Recarga', 2.00, true);
insert into ids select 'zone', id from public.delivery_zones where tenant_id = pg_temp.id('t') limit 1;
insert into ids select 'slot', id from public.delivery_slots where tenant_id = pg_temp.id('t') limit 1;
insert into ids select 'reg', id from public.cash_registers where tenant_id = pg_temp.id('t');

insert into vals select 'o', public.place_web_order('pagos-test', '04121112233', 'Carla Ruiz', 'Calle 5 casa 2', pg_temp.id('zone'), pg_temp.id('slot'),
  private.tenant_today(pg_temp.id('t')), jsonb_build_array(jsonb_build_object('product_id', pg_temp.id('W'), 'qty', 2)), 'mobile_payment')::text;
insert into ids select 'o', (pg_temp.val('o')::jsonb ->> 'id')::uuid;
insert into vals select 'sig', pg_temp.val('o')::jsonb ->> 'signature';

-- ---------------------------------------------------------------------
-- 1. Only the Edge Function (service role) can submit reports
-- ---------------------------------------------------------------------
select is((pg_temp.val('o')::jsonb ->> 'payment_status'), 'unpaid', 'A new order is unpaid');

select pg_temp.login(pg_temp.id('owner'));
select throws_ok($$ select public.submit_payment_report(pg_temp.id('o'), pg_temp.val('sig'), 'mobile_payment', 400, '123456', null) $$,
  '42501', null, 'Signed-in users cannot submit reports directly');
select pg_temp.logout();

set local role service_role;
select throws_ok($$ select public.submit_payment_report(pg_temp.id('o'), repeat('0', 24), 'mobile_payment', 400, '123456', null) $$,
  '42501', null, 'A forged order link is rejected');
select throws_ok($$ select public.submit_payment_report(pg_temp.id('o'), pg_temp.val('sig'), 'mobile_payment', 400, '123456', 'otra-empresa/x/y.jpg') $$,
  '23514', null, 'A proof path outside the order folder is rejected');
select throws_ok($$ select public.submit_payment_report(pg_temp.id('o'), pg_temp.val('sig'), 'cash_usd', 4, '123456', null) $$,
  '23514', null, 'Only mobile payment or USDT can be reported');
select lives_ok($$ select public.submit_payment_report(pg_temp.id('o'), pg_temp.val('sig'), 'mobile_payment', 400, '7788 99',
  pg_temp.id('t')::text || '/' || pg_temp.id('o')::text || '/proof.jpg') $$, 'A valid report with proof is stored');
reset role;

select is(private.order_payment_status(pg_temp.id('o')), 'reported', 'The order now shows a reported payment');
select is((select reference from public.order_payment_reports where order_id = pg_temp.id('o')), '778899', 'Spaces are removed from the reference');
select is((public.get_public_order(pg_temp.id('o'), pg_temp.val('sig')) ->> 'payment_status'), 'reported',
  'The customer sees the payment as reported on the tracking page');

-- ---------------------------------------------------------------------
-- 2. Review
-- ---------------------------------------------------------------------
insert into vals select 'rep', id::text from public.order_payment_reports where order_id = pg_temp.id('o');

select pg_temp.login(pg_temp.id('seller'));
select throws_ok($$ select public.review_payment_report(pg_temp.val('rep')::bigint, true) $$, '42501', null, 'A seller cannot accept payments');
select is_empty('select 1 from public.order_payment_reports', 'A seller without the order does not see its payments');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('owner'));
select lives_ok($$ select public.review_payment_report(pg_temp.val('rep')::bigint, true, 'Visto en el banco') $$, 'Owner accepts the payment');
select throws_ok($$ select public.review_payment_report(pg_temp.val('rep')::bigint, false) $$, '23514', null, 'A payment is reviewed once');
select lives_ok($$ select public.update_order(pg_temp.id('o'), 'confirmed', pg_temp.id('driver')) $$, 'Owner assigns the driver');
select pg_temp.logout();

select is(private.order_payment_status(pg_temp.id('o')), 'paid', 'Accepted report = paid');

-- ---------------------------------------------------------------------
-- 3. Prepaid delivery: the sale payment is already verified
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('driver'));
select is((select count(*)::int from public.order_payment_reports), 1, 'The assigned driver sees the order payment');
select public.open_shift(pg_temp.id('t'), pg_temp.id('reg'), 0, 0);
select lives_ok($$ select public.deliver_order(pg_temp.id('o'),
  '[{"method":"mobile_payment","amount":400,"reference":"778899"}]', 0, 0, pg_temp.id('reg'), 0, 0) $$,
  'Driver delivers a prepaid order');
select pg_temp.logout();

select is((select verification from public.sale_payments where sale_id = pg_temp.id('o')), 'verified',
  'The prepaid mobile payment is verified automatically');

-- ---------------------------------------------------------------------
-- 4. Customer database
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('owner'));
select results_eq(
  $$ select (c ->> 'name'), (c ->> 'orders_count')::int, (c ->> 'total_usd')::numeric
     from jsonb_array_elements(public.list_customers(pg_temp.id('t'))) c $$,
  $$ values ('Carla Ruiz'::text, 1, 4.00::numeric) $$,
  'Customer list shows orders and total spent');
select throws_ok($$ select public.create_customer(pg_temp.id('t'), '0412-111.22.33', 'Otra Carla') $$, '23505', null,
  'Two customers cannot share a phone');
select pg_temp.logout();

select * from finish();
rollback;
