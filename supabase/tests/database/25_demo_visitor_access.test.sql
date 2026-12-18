begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

create temp table ids(k text primary key, v uuid default gen_random_uuid());
insert into ids(k) values ('demo'), ('other'), ('visitor'), ('seller'), ('other_owner'), ('buyer');
grant select on ids to authenticated, service_role;
create function pg_temp.id(k1 text) returns uuid language sql stable as $$
  select v from ids where k = k1
$$;
grant execute on function pg_temp.id(text) to authenticated, service_role;

insert into auth.users (id, aud, role, email, email_confirmed_at) values
  (pg_temp.id('visitor'), 'authenticated', 'authenticated', 'demo-visitor@fixture.test', now()),
  (pg_temp.id('seller'), 'authenticated', 'authenticated', 'demo-seller@fixture.test', now()),
  (pg_temp.id('other_owner'), 'authenticated', 'authenticated', 'other-owner@fixture.test', now()),
  (pg_temp.id('buyer'), 'authenticated', 'authenticated', 'demo-buyer@fixture.test', now());
insert into public.tenants (id, slug, name) values
  (pg_temp.id('demo'), 'demo-llenapp', 'Agua Cristalina (demo)'),
  (pg_temp.id('other'), 'demo-guard-neighbor', 'Otra planta');
insert into public.tenant_modules (tenant_id, module_code)
select t, code from public.modules, unnest(array[pg_temp.id('demo'), pg_temp.id('other')]) t
where code in ('pos', 'cash', 'customers', 'delivery', 'web_orders', 'water_inventory');
insert into public.tenant_members (tenant_id, user_id, role)
values (pg_temp.id('other'), pg_temp.id('other_owner'), 'owner');
insert into public.products (tenant_id, name, price_usd, stock_mode, sort_order, web_enabled) values
  (pg_temp.id('demo'), 'Recarga 19 L', 1.5, 'none', 1, true),
  (pg_temp.id('demo'), 'Agua 5 L', 0.85, 'none', 2, true);

-- Only the service role reaches the Edge Function entry points.
select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id('other_owner'), 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$ select public.demo_provision(pg_temp.id('visitor'), pg_temp.id('seller')) $$,
  '42501', null, 'A signed-in user cannot provision the demo');
reset role;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select is(public.demo_provision(pg_temp.id('visitor'), pg_temp.id('seller')), pg_temp.id('demo'), 'Provisioning links the demo plant');
select is((public.demo_begin(repeat('a', 64)) ->> 'visitor_user_id')::uuid, pg_temp.id('visitor'), 'demo_begin reports the visitor');
reset role;

select is((select role::text from public.tenant_members where tenant_id = pg_temp.id('demo') and user_id = pg_temp.id('visitor')),
  'owner', 'The visitor sees the demo as its owner');
select ok((select pin_hash = extensions.crypt('2468', pin_hash) from public.tenant_members
  where tenant_id = pg_temp.id('demo') and user_id = pg_temp.id('seller')), 'The demo seller has the published PIN');
select ok((select count(*) from public.tanks where tenant_id = pg_temp.id('demo')) = 2, 'Sample tanks are seeded');
select ok((select count(*) from public.customers where tenant_id = pg_temp.id('demo')) >= 5, 'Sample customers are seeded');
select is((select count(*) from public.orders where tenant_id = pg_temp.id('demo')), 3::bigint, 'Sample orders are seeded');

-- As the shared visitor
select set_config('request.jwt.claims', jsonb_build_object('sub', pg_temp.id('visitor'), 'role', 'authenticated')::text, true);
set local role authenticated;
select throws_ok($$ update public.tenants set name = 'Hackeada' where id = pg_temp.id('demo') $$,
  '42501', null, 'The visitor cannot rename the demo plant');
select throws_ok($$ select public.upsert_tenant_member(pg_temp.id('demo'), pg_temp.id('seller'), 'seller', false, false) $$,
  '42501', null, 'The visitor cannot change the staff');
select throws_ok($$ select public.set_member_pin(pg_temp.id('demo'), pg_temp.id('seller'), '8642') $$,
  '42501', null, 'The visitor cannot change the demo PIN');
select is((select count(*) from public.tenants where id = pg_temp.id('other')), 0::bigint, 'The visitor cannot see other plants');
update public.tenants set settings = settings || '{"visitor_tried":true}' where id = pg_temp.id('demo');
update public.products set name = 'Producto cambiado por un visitante' where tenant_id = pg_temp.id('demo') and sort_order = 1;
reset role;

select throws_ok($$ insert into private.portal_customer_profiles (tenant_id, user_id, identity_document, name, phone, address)
  values (pg_temp.id('demo'), pg_temp.id('buyer'), 'V12345678', 'Cliente', '584121234567', 'Dirección de prueba') $$,
  '42501', null, 'The demo portal keeps no customer profiles');

-- Nightly reset puts the catalog back and keeps the accounts.
select is(private.demo_reset(), 1, 'The reset handles the demo plant');
select is((select count(*) from public.products where tenant_id = pg_temp.id('demo') and name = 'Recarga 19 L'), 1::bigint,
  'The reset restores the original catalog');
select ok((select not (settings ? 'visitor_tried') from public.tenants where id = pg_temp.id('demo')),
  'The reset restores the settings');

select * from finish();
rollback;
