-- Sales made without internet (sync_offline_sale) and create_sale on the
-- shared writer. Run with: npm run test:db
begin;

create extension if not exists pgtap with schema extensions;

select plan(17);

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
create function pg_temp.line(p_product text, p_qty numeric, p_price numeric) returns jsonb language sql stable as
  $$ select jsonb_build_array(jsonb_build_object('product_id', pg_temp.id(p_product), 'qty', p_qty, 'unit_price_usd', p_price)) $$;
create function pg_temp.pay(p_method text, p_amount numeric) returns jsonb language sql immutable as
  $$ select jsonb_build_array(jsonb_build_object('method', p_method, 'amount', p_amount)) $$;
create function pg_temp.yesterday() returns date language sql stable as
  $$ select pg_temp.val('yesterday')::date $$;
-- An offline sale from the plant laptop, sold p_hours ago.
create function pg_temp.sync(p_sale uuid, p_hours numeric, p_items jsonb, p_payments jsonb, p_rate numeric,
                             p_token text, p_shift uuid default null)
returns jsonb language sql as $$
  select public.sync_offline_sale(pg_temp.id('t'), p_sale, now() - p_hours * interval '1 hour',
    p_items, p_payments, 0, 0, p_rate, pg_temp.yesterday(), p_token, null, null, pg_temp.id('reg'),
    coalesce(p_shift, pg_temp.id('shift')))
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
  ('s2', gen_random_uuid()),
  ('s3', gen_random_uuid()),
  ('s4', gen_random_uuid()),
  ('s5', gen_random_uuid());

insert into public.tenants (id, name, slug, settings) values
  (pg_temp.id('t'), 'Offline Test', 'offline-test', '{"inventory":{"on_insufficient":"block"}}'),
  (pg_temp.id('t2'), 'Otra Planta', 'otra-offline', '{}');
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

-- The seller opened the shift 6 hours ago.
select pg_temp.login(pg_temp.id('seller'));
insert into ids select 'shift', public.open_shift(pg_temp.id('t'), pg_temp.id('reg'), 0, 0);
select pg_temp.logout();
update public.cash_shifts set opened_at = now() - interval '6 hours' where id = pg_temp.id('shift');

-- The seller unlocked the plant laptop with the PIN 5 hours ago.
select pg_temp.login(pg_temp.id('station'));
insert into vals select 'token', public.pos_unlock(pg_temp.id('t'), '5826') ->> 'token';
select pg_temp.logout();
update private.pos_sessions set created_at = now() - interval '5 hours' where tenant_id = pg_temp.id('t');

-- ---------------------------------------------------------------------
-- 1. Rate, time and price of the moment of sale
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('station'));
select lives_ok(
  $$ select pg_temp.sync(pg_temp.id('s1'), 1, pg_temp.line('W', 1, 1.00), pg_temp.pay('cash_ves', 100), 100, pg_temp.val('token')) $$,
  'A sale paid at yesterday''s rate is accepted after the rate changed');
select is(
  (pg_temp.sync(pg_temp.id('s1'), 1, pg_temp.line('W', 1, 1.00), pg_temp.pay('cash_ves', 100), 100, pg_temp.val('token')) ->> 'duplicate')::boolean,
  true, 'Sending the same sale again never duplicates it');
select throws_ok(
  $$ select pg_temp.sync(gen_random_uuid(), 1, pg_temp.line('W', 1, 1.00), pg_temp.pay('cash_ves', 105), 105, pg_temp.val('token')) $$,
  '23514', null, 'A rate the company never had is rejected');
select throws_ok(
  $$ select pg_temp.sync(gen_random_uuid(), -24, pg_temp.line('W', 1, 1.00), pg_temp.pay('cash_usd', 1), 100, pg_temp.val('token')) $$,
  '23514', null, 'A sale dated in the future is rejected');
select lives_ok(
  $$ select pg_temp.sync(pg_temp.id('s2'), 2, pg_temp.line('B', 2, 1.50), pg_temp.pay('cash_usd', 3), 100, pg_temp.val('token')) $$,
  'An offline sale at the old price is accepted even without enough stock in block mode');
select throws_ok(
  $$ select pg_temp.sync(gen_random_uuid(), 1, pg_temp.line('W', 1, 1.00), pg_temp.pay('cash_usd', 1), 100, null) $$,
  '42501', null, 'The plant laptop needs the seller''s PIN session');
select pg_temp.logout();

select results_eq(
  $$ select s.rate_ves, s.seller_id, s.created_at < now() - interval '50 minutes', s.offline_synced_at is not null, s.shift_id
     from public.sales s where s.id = pg_temp.id('s1') $$,
  $$ values (100.0000::numeric(18,4), pg_temp.id('seller'), true, true, pg_temp.id('shift')) $$,
  'The sale keeps its rate, seller, time of sale and shift');
select results_eq(
  $$ select s.stock_warning, i.unit_price_usd from public.sales s join public.sale_items i on i.sale_id = s.id
     where s.id = pg_temp.id('s2') $$,
  $$ values (true, 1.50::numeric(12,2)) $$,
  'The sale keeps the price that was charged and flags the missing stock');

select pg_temp.login(pg_temp.id('owner2'));
select throws_ok(
  $$ select pg_temp.sync(gen_random_uuid(), 1, pg_temp.line('W', 1, 1.00), pg_temp.pay('cash_usd', 1), 100, null) $$,
  '42501', null, 'Another company cannot send sales here');
select pg_temp.logout();

-- ---------------------------------------------------------------------
-- 2. create_sale (online) is unchanged
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('seller'));
select lives_ok(
  $$ select public.create_sale(pg_temp.id('t'), pg_temp.id('s3'), pg_temp.line('W', 1, 0.01), pg_temp.pay('cash_ves', 120),
       0, 0, null, null, null, pg_temp.id('reg')) $$,
  'An online sale uses today''s rate and the server price');
select throws_ok(
  $$ select public.create_sale(pg_temp.id('t'), gen_random_uuid(), pg_temp.line('B', 1, 2), pg_temp.pay('cash_usd', 2),
       0, 0, null, null, null, pg_temp.id('reg')) $$,
  '23514', null, 'Online sales still respect block mode after an offline sale');
select pg_temp.logout();

select results_eq(
  $$ select s.rate_ves, s.total_usd, s.offline_synced_at is null from public.sales s where s.id = pg_temp.id('s3') $$,
  $$ values (120.0000::numeric(18,4), 1.00::numeric(12,2), true) $$,
  'The online sale ignores prices sent by the device');

-- ---------------------------------------------------------------------
-- 3. The PIN session was locked after the sale
-- ---------------------------------------------------------------------
update private.pos_sessions set revoked_at = now() - interval '2 hours' where tenant_id = pg_temp.id('t');

select pg_temp.login(pg_temp.id('station'));
select lives_ok(
  $$ select pg_temp.sync(pg_temp.id('s4'), 3, pg_temp.line('W', 1, 1.00), pg_temp.pay('cash_usd', 1), 100, pg_temp.val('token')) $$,
  'A sale made before the device was locked is accepted');
select throws_ok(
  $$ select pg_temp.sync(gen_random_uuid(), 0.5, pg_temp.line('W', 1, 1.00), pg_temp.pay('cash_usd', 1), 100, pg_temp.val('token')) $$,
  '42501', null, 'A sale made after the device was locked is rejected');
select pg_temp.logout();

-- ---------------------------------------------------------------------
-- 4. The shift was closed before the sale arrived
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('seller'));
select public.close_shift(pg_temp.id('shift'), 0, 0, 0, 0, 0);
select pg_temp.logout();
insert into vals select 'before', expected_cash_usd::text || '/' || sales_count from public.cash_shifts where id = pg_temp.id('shift');

select pg_temp.login(pg_temp.id('station'));
select lives_ok(
  $$ select pg_temp.sync(pg_temp.id('s5'), 4, pg_temp.line('W', 1, 1.00), pg_temp.pay('cash_usd', 1), 100, pg_temp.val('token')) $$,
  'A late sale is recorded in its shift even if the shift is closed');
select throws_ok(
  $$ select pg_temp.sync(gen_random_uuid(), 4, pg_temp.line('W', 1, 1.00), pg_temp.pay('cash_usd', 1), 100, pg_temp.val('token'), gen_random_uuid()) $$,
  '23514', null, 'A shift that does not exist is rejected');
select pg_temp.logout();

select is(
  (select expected_cash_usd::text || '/' || sales_count from public.cash_shifts where id = pg_temp.id('shift')),
  (split_part(pg_temp.val('before'), '/', 1)::numeric + 1)::numeric(12,2)::text || '/' || (split_part(pg_temp.val('before'), '/', 2)::int + 1),
  'The closed shift expects the extra dollar and counts the extra sale');

select * from finish();
rollback;
