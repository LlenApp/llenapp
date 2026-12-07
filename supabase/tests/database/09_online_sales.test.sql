-- Online sale and PIN lifecycle with the server as the source of truth.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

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
create function pg_temp.line(p_product text, p_qty numeric, p_price numeric) returns jsonb language sql stable as
  $$ select jsonb_build_array(jsonb_build_object('product_id', pg_temp.id(p_product), 'qty', p_qty, 'unit_price_usd', p_price)) $$;
create function pg_temp.pay(p_method text, p_amount numeric) returns jsonb language sql immutable as
  $$ select jsonb_build_array(jsonb_build_object('method', p_method, 'amount', p_amount)) $$;
create function pg_temp.yesterday() returns date language sql stable as
  $$ select pg_temp.val('yesterday')::date $$;
create function pg_temp.charge(p_sale text, p_product text, p_qty numeric, p_cash numeric, p_token text)
returns jsonb language sql as $$
  select public.create_sale(pg_temp.id('t'), pg_temp.id(p_sale), pg_temp.line(p_product, p_qty, 0.01),
    pg_temp.pay('cash_ves', p_cash), 0, 0, p_token, null, null, pg_temp.id('reg'))
$$;

grant execute on all functions in schema pg_temp to authenticated;

-- ---------------------------------------------------------------------
-- Fixture: yesterday's rate was 100, today's is 120. Stock mode "block".
-- ---------------------------------------------------------------------
insert into ids values
  ('owner',   pg_temp.new_user('oo@t.test', 'Olga Dueña')),
  ('seller',  pg_temp.new_user('os@t.test', 'Omar Vendedor')),
  ('station', pg_temp.new_user('ol@t.test', 'Laptop')),
  ('owner2',  pg_temp.new_user('oo2@t.test', 'Otra')),
  ('t',  gen_random_uuid()),
  ('t2', gen_random_uuid()),
  ('W',  gen_random_uuid()),
  ('B',  gen_random_uuid()),
  ('s1', gen_random_uuid()),
  ('s2', gen_random_uuid());

insert into public.tenants (id, name, slug, settings) values
  (pg_temp.id('t'), 'Online POS Test', 'online-pos-test', '{"inventory":{"on_insufficient":"block"}}'),
  (pg_temp.id('t2'), 'Otra Planta', 'otra-online', '{}');
insert into vals values ('yesterday', (private.tenant_today(pg_temp.id('t')) - 1)::text);
insert into public.tenant_modules (tenant_id, module_code)
select t, code from public.modules, unnest(array[pg_temp.id('t'), pg_temp.id('t2')]) t where tier = 'base';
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

select pg_temp.login(pg_temp.id('station'));
insert into vals select 'token', public.pos_unlock(pg_temp.id('t'), '5826') ->> 'token';

select throws_ok(
  $$ select pg_temp.charge('s1', 'W', 1, 120, null) $$,
  '42501', null, 'A station sale requires a PIN token');
select lives_ok(
  $$ select pg_temp.charge('s1', 'W', 1, 120, pg_temp.val('token')) $$,
  'Current PIN, price and rate are accepted');
select is(
  (pg_temp.charge('s1', 'W', 1, 120, pg_temp.val('token')) ->> 'duplicate')::boolean,
  true, 'A retry with the same sale ID is idempotent');
select throws_ok(
  $$ select pg_temp.charge('s2', 'B', 2, 480, pg_temp.val('token')) $$,
  '23514', null, 'Insufficient stock blocks an online sale');
select lives_ok(
  $$ select public.pos_lock(pg_temp.val('token')) $$,
  'The station revokes its active token');
select throws_ok(
  $$ select pg_temp.charge('s2', 'W', 1, 120, pg_temp.val('token')) $$,
  '42501', null, 'Revoked PIN cannot record a new sale');
select pg_temp.logout();

select results_eq(
  $$ select s.rate_ves, s.total_usd, s.seller_id, s.shift_id, s.offline_synced_at is null
     from public.sales s where s.id = pg_temp.id('s1') $$,
  $$ values (120.0000::numeric(18,4), 1.00::numeric(12,2), pg_temp.id('seller'), pg_temp.id('shift'), true) $$,
  'The sale uses the server price and rate and belongs to the right seller and shift');
select pg_temp.login(pg_temp.id('owner2'));
select throws_ok(
  $$ select pg_temp.charge('s2', 'W', 1, 120, null) $$,
  '42501', null, 'Another tenant cannot write a sale to this plant');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('seller'));
select public.close_shift(pg_temp.id('shift'), 0, 120, 0, 0, 0);
select throws_ok(
  $$ select pg_temp.charge('s2', 'W', 1, 120, null) $$,
  '23514', null, 'A new sale cannot be posted to a closed shift');
select pg_temp.logout();
select results_eq(
  $$ select expected_cash_ves, sales_count from public.cash_shifts where id = pg_temp.id('shift') $$,
  $$ values (120.00::numeric(14,2), 1::integer) $$,
  'Blind close counts the sale and payment exactly once');

select * from finish();
rollback;
