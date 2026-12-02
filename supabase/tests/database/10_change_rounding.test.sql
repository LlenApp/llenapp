-- Rounded change in bolívares (create_sale / record_sale).
-- Run with: npm run test:db
begin;

create extension if not exists pgtap with schema extensions;

select plan(7);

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
grant select, insert on ids to authenticated;
create function pg_temp.id(p_k text) returns uuid language sql stable as $$ select v from ids where k = p_k $$;

-- One "Recarga" of 1 USD paid with Bs 200 at a rate of 120: Bs 80 of change are owed.
create function pg_temp.sell(p_sale uuid, p_pay_method text, p_pay numeric, p_change_usd numeric, p_change_ves numeric)
returns jsonb language sql as $$
  select public.create_sale(pg_temp.id('t'), p_sale,
    jsonb_build_array(jsonb_build_object('product_id', pg_temp.id('W'), 'qty', 1)),
    jsonb_build_array(jsonb_build_object('method', p_pay_method, 'amount', p_pay)),
    p_change_usd, p_change_ves, null, null, null, pg_temp.id('reg'))
$$;
grant execute on all functions in schema pg_temp to authenticated;

insert into ids values
  ('owner', pg_temp.new_user('cr@t.test', 'Carla Dueña')),
  ('t', gen_random_uuid()),
  ('W', gen_random_uuid()),
  ('exact', gen_random_uuid()),
  ('up', gen_random_uuid()),
  ('down', gen_random_uuid());

insert into public.tenants (id, name, slug) values (pg_temp.id('t'), 'Vuelto Test', 'vuelto-test');
insert into public.tenant_modules (tenant_id, module_code)
select pg_temp.id('t'), code from public.modules where tier = 'base';
insert into public.tenant_members (tenant_id, user_id, role) values (pg_temp.id('t'), pg_temp.id('owner'), 'owner');
insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source)
values (pg_temp.id('t'), private.tenant_today(pg_temp.id('t')), 120, 'bcv');
insert into public.products (id, tenant_id, name, price_usd, stock_mode, stock_qty)
values (pg_temp.id('W'), pg_temp.id('t'), 'Recarga', 1.00, 'none', 0);
insert into ids select 'reg', id from public.cash_registers where tenant_id = pg_temp.id('t');

select pg_temp.login(pg_temp.id('owner'));
insert into ids select 'shift', public.open_shift(pg_temp.id('t'), pg_temp.id('reg'), 0, 0);

select lives_ok($$ select pg_temp.sell(pg_temp.id('exact'), 'cash_ves', 200, 0, 80) $$,
  'Exact change is accepted');
select lives_ok($$ select pg_temp.sell(pg_temp.id('up'), 'cash_ves', 200, 0, 90) $$,
  'Change rounded up (Bs 90 instead of Bs 80) is accepted');
select lives_ok($$ select pg_temp.sell(pg_temp.id('down'), 'cash_ves', 200, 0, 70) $$,
  'Change rounded down (Bs 70 instead of Bs 80) is accepted');
select throws_ok($$ select pg_temp.sell(gen_random_uuid(), 'cash_ves', 200, 0, 200) $$,
  '23514', null, 'Change more than 0.50 USD away from what is owed is rejected');
select throws_ok($$ select pg_temp.sell(gen_random_uuid(), 'cash_ves', 120, 0, 10) $$,
  '23514', null, 'No change can be given when the sale was paid exactly');
select pg_temp.logout();

select results_eq(
  $$ select change_rounding_usd from public.sales
     where id in (pg_temp.id('exact'), pg_temp.id('up'), pg_temp.id('down'))
     order by change_rounding_usd $$,
  $$ values (-0.0833::numeric), (0::numeric), (0.0833::numeric) $$,
  'The rounding is recorded on each sale (positive = the plant gave more)');

select is(
  (select cash_ves from private.shift_expected(pg_temp.id('shift'))),
  360::numeric, 'Expected Bs in the drawer uses the change actually handed out (3 x 200 - 80 - 90 - 70)');

select * from finish();
rollback;
