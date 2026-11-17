-- Platform admin: overview, suspend, onboarding, product template and demo.
-- Run with: npm run test:db
begin;

create extension if not exists pgtap with schema extensions;

select plan(24);

create function pg_temp.new_user(p_email text) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', p_email,
          jsonb_build_object('full_name', p_email));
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
grant select, insert on ids to authenticated;
create function pg_temp.id(p_k text) returns uuid language sql stable as $$ select v from ids where k = p_k $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into ids values
  ('admin', pg_temp.new_user('admin@t.test')),
  ('owner', pg_temp.new_user('owner@t.test')),
  ('owner2', pg_temp.new_user('owner2@t.test'));
insert into public.platform_admins values (pg_temp.id('admin'));

-- ---------------------------------------------------------------------
-- Onboarding
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('owner'));
select throws_ok($$ select public.onboard_tenant('X', 'xx-test', pg_temp.id('owner'), 'base') $$, '42501', null,
  'Only the platform admin can onboard companies');
select throws_ok('select public.platform_overview()', '42501', null, 'Only the platform admin sees the overview');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('admin'));
insert into ids select 'pro', public.onboard_tenant('Planta Nueva', 'planta-nueva', pg_temp.id('owner'), 'pro',
  'Planta Nueva C.A.', 'j-12345678-9', '0412-555 0000', 'Valencia', 'water_plant');
insert into ids select 'base', public.onboard_tenant('Planta Básica', 'planta-basica', pg_temp.id('owner2'), 'base');
select throws_ok($$ select public.onboard_tenant('Otra', 'planta-nueva', pg_temp.id('owner2'), 'base') $$, '23505', null,
  'Web address (slug) must be unique');
select throws_ok($$ select public.onboard_tenant('Otra', 'otra-x', pg_temp.id('owner2'), 'gold') $$, '23514', null,
  'Unknown plans are rejected');
select pg_temp.logout();

select is((select tax_id from public.tenants where id = pg_temp.id('pro')), 'J-12345678-9', 'Company details are saved');
select is((select phone from public.tenants where id = pg_temp.id('pro')), '0412555000'||'0', 'Phone is cleaned');
select ok(private.module_enabled(pg_temp.id('pro'), 'delivery'), 'Pro plan enables delivery');
select ok(not private.module_enabled(pg_temp.id('base'), 'delivery'), 'Base plan does not enable delivery');
select is((select count(*)::int from public.products where tenant_id = pg_temp.id('pro')), 9, 'Water plant template adds 9 products');
select is((select count(*)::int from public.products where tenant_id = pg_temp.id('pro') and is_active), 0,
  'Template products start inactive until the owner sets prices');
select is((select count(*)::int from public.product_recipes where tenant_id = pg_temp.id('pro')), 8,
  'Template products come with their water recipes');
select is((select count(*)::int from public.cash_registers where tenant_id = pg_temp.id('pro')), 1, 'New company has a register');
select is((select count(*)::int from public.delivery_slots where tenant_id = pg_temp.id('pro')), 2, 'New company has delivery slots');

select pg_temp.login(pg_temp.id('owner'));
select is(public.apply_product_template(pg_temp.id('pro'), 'water_plant'), 0, 'Applying the template twice adds nothing');
select throws_ok($$ select public.apply_product_template(pg_temp.id('base'), 'water_plant') $$, '42501', null,
  'An owner cannot apply templates to another company');
select pg_temp.logout();

-- ---------------------------------------------------------------------
-- Overview and suspension
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('admin'));
select is((select count(*)::int from jsonb_array_elements(public.platform_overview()) e where e ->> 'slug' in ('planta-nueva', 'planta-basica')), 2,
  'Overview lists the companies');
select lives_ok($$ select public.set_tenant_active(pg_temp.id('base'), false) $$, 'Platform admin suspends a company');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('owner2'));
select is_empty('select 1 from public.tenants', 'Staff of a suspended company lose access');
select pg_temp.logout();

-- ---------------------------------------------------------------------
-- Demo company
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('admin'));
insert into ids select 'demo', public.create_demo_tenant();
select is(public.create_demo_tenant(), pg_temp.id('demo'), 'Creating the demo twice returns the same company');
select pg_temp.logout();

select cmp_ok((select count(*)::int from public.sales where tenant_id = pg_temp.id('demo')), '>=', 100,
  'Demo has at least 100 sales over 14 days');
select is((select count(*)::int from public.cash_shifts where tenant_id = pg_temp.id('demo') and status = 'closed'), 14,
  'Demo has 14 closed shifts');
select is((select count(*)::int from public.cash_shifts where tenant_id = pg_temp.id('demo') and counted_cash_usd <> expected_cash_usd), 1,
  'One demo shift shows a cash difference');
select results_eq(
  $$ select status, count(*)::int from public.orders where tenant_id = pg_temp.id('demo') group by status order by status $$,
  $$ values ('confirmed'::text, 2), ('dispatched'::text, 1), ('new'::text, 3) $$,
  'Demo has orders in every dispatch column');
select is((select count(*)::int from public.customers where tenant_id = pg_temp.id('demo')), 12, 'Demo has 12 customers');

select * from finish();
rollback;
