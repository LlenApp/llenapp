-- Control API (used only by the provider's portal through the server key)
-- and licensing: modules, payment warning, suspension, reset and delete.
begin;

create extension if not exists pgtap with schema extensions;

select plan(34);

create function pg_temp.new_user(p_email text) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (instance_id, id, aud, role, email) values
    ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', p_email);
  return v_id;
end $$;
create function pg_temp.login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.as_server() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('role', 'service_role', true);
end $$;
create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create temp table ids (k text primary key, v uuid);
grant select, insert on ids to authenticated, service_role;
create function pg_temp.id(p_k text) returns uuid language sql stable as $$ select v from ids where k = p_k $$;
grant execute on all functions in schema pg_temp to authenticated, service_role;

insert into ids values
  ('owner', pg_temp.new_user('own@c.test')), ('seller', pg_temp.new_user('sel@c.test')),
  ('new_owner', pg_temp.new_user('new@c.test')), ('b_owner', pg_temp.new_user('bown@c.test'));

-- ---------------------------------------------------------------------
-- Legacy provider role is disabled and uncallable by authenticated users.
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('owner'));
select throws_ok($$ select * from public.platform_admins $$, '42501', null, 'platform_admins table is revoked from app users');
select throws_ok($$ select public.platform_overview() $$, '42501', null, 'legacy platform functions are revoked from app users');
select pg_temp.logout();

-- ---------------------------------------------------------------------
-- Creating companies (server key only).
-- ---------------------------------------------------------------------
select pg_temp.as_server();
insert into ids values
  ('a', public.control_create_tenant('Planta Uno', 'planta-uno', pg_temp.id('owner'), 'pro', null, 'j-1', '0412-000-0000', null, 'water_plant')),
  ('b', public.control_create_tenant('Planta Dos', 'planta-dos', pg_temp.id('b_owner'), 'base'));
select pg_temp.logout();
insert into public.tenant_members (tenant_id, user_id, role) values (pg_temp.id('a'), pg_temp.id('seller'), 'seller');
insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source) values (pg_temp.id('a'), current_date, 100, 'manual');
insert into public.tanks (tenant_id, name, capacity_l, water_type, level_l) values (pg_temp.id('a'), 'F1', 1000, 'filtered', 900);
insert into public.delivery_zones (tenant_id, name) values (pg_temp.id('a'), 'Centro');
insert into public.delivery_slots (tenant_id, name) values (pg_temp.id('a'), 'Mañana');

select ok((select count(*) from public.products where tenant_id = pg_temp.id('a')) > 0, 'the water template loaded products');
select ok(private.module_enabled(pg_temp.id('a'), 'web_orders'), 'plan pro turns on pro modules');
select is((select count(*) from public.modules m where m.tier in ('base', 'pro') and private.module_enabled(pg_temp.id('b'), m.code)), (select count(*) from public.modules where tier in ('base', 'pro')), 'legacy base input provisions every module of the single plan');

select pg_temp.as_server();
select throws_ok($$ select public.control_create_tenant('Otra', 'planta-uno', pg_temp.id('owner'), 'base') $$, '23505', null, 'the web address must be unique');
select is(jsonb_array_length(public.control_overview()), 2 + (select count(*)::int from public.tenants where id not in (pg_temp.id('a'), pg_temp.id('b'))), 'overview lists every company');
select is((select e ->> 'email' from jsonb_array_elements(public.control_overview()) e where e ->> 'slug' = 'planta-uno') , null, 'overview rows do not expose a raw email field');
select is((select e -> 'owner' ->> 'email' from jsonb_array_elements(public.control_overview()) e where e ->> 'slug' = 'planta-uno'), 'own@c.test', 'overview shows the owner');
select ok(jsonb_array_length(public.control_stats(pg_temp.id('a'), 7) -> 'days') = 7, 'stats returns one row per day');
select pg_temp.logout();

-- ---------------------------------------------------------------------
-- Staff cannot use the control API.
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('owner'));
select throws_ok($$ select public.control_overview() $$, '42501', null, 'an owner cannot read the overview');
select throws_ok($$ select public.control_set_license(pg_temp.id('a'), 'active') $$, '42501', null, 'an owner cannot change the license');
select throws_ok($$ select public.control_set_module(pg_temp.id('a'), 'fiscal', true) $$, '42501', null, 'an owner cannot turn modules on');
select throws_ok($$ update public.tenants set license_status = 'active' where id = pg_temp.id('a') $$, '42501', null, 'the license column is not writable from the app');
select pg_temp.logout();

-- ---------------------------------------------------------------------
-- Licensing: warning (owner only), then suspended.
-- ---------------------------------------------------------------------
select pg_temp.as_server();
select public.control_set_license(pg_temp.id('a'), 'warning', 'Tu mensualidad vence el viernes', current_date + 3);
select pg_temp.logout();

select pg_temp.login(pg_temp.id('owner'));
select is(public.get_my_context() -> 'memberships' -> 0 -> 'license' ->> 'message', 'Tu mensualidad vence el viernes', 'the owner sees the payment warning');
select pg_temp.logout();
select pg_temp.login(pg_temp.id('seller'));
select is(public.get_my_context() -> 'memberships' -> 0 -> 'license' ->> 'message', null, 'staff do not see the payment message');
select is(public.get_my_context() -> 'memberships' -> 0 -> 'license' ->> 'status', 'warning', 'staff know only the status');
select pg_temp.logout();
select ok(private.module_enabled(pg_temp.id('a'), 'pos'), 'a warning keeps the business running');

select pg_temp.as_server();
select public.control_set_license(pg_temp.id('a'), 'suspended', 'Servicio suspendido por falta de pago');
select pg_temp.logout();
select ok(not private.module_enabled(pg_temp.id('a'), 'pos') and private.module_enabled(pg_temp.id('a'), 'core'), 'suspended: only the core stays on');
select is(public.get_web_catalog('planta-uno'), null, 'suspended: the web portal is closed');

select pg_temp.login(pg_temp.id('owner'));
select is(jsonb_array_length(public.get_my_context() -> 'memberships' -> 0 -> 'modules'), 1, 'suspended: the owner context lists only the core');
select throws_ok($$ select public.place_web_order('planta-uno', '04140000000', 'Ana', 'Calle 1',
    (select id from public.delivery_zones where tenant_id = pg_temp.id('a')), (select id from public.delivery_slots where tenant_id = pg_temp.id('a')),
    current_date, (select jsonb_build_array(jsonb_build_object('product_id', id, 'qty', 1)) from public.products where tenant_id = pg_temp.id('a') limit 1)) $$,
  null, null, 'suspended: no web orders');
select pg_temp.logout();

select pg_temp.as_server();
select public.control_set_license(pg_temp.id('a'), 'active');
select pg_temp.logout();
select ok(private.module_enabled(pg_temp.id('a'), 'pos'), 'paying again turns the business back on');

-- ---------------------------------------------------------------------
-- People, reset and delete.
-- ---------------------------------------------------------------------
select pg_temp.as_server();
select public.control_set_owner(pg_temp.id('a'), pg_temp.id('new_owner'));
select public.control_remove_member(pg_temp.id('a'), pg_temp.id('seller'));
select is(jsonb_array_length(public.control_tenant_members(pg_temp.id('a'))), 2, 'owner added and seller removed');
select ok((public.control_reset_tenant(pg_temp.id('a')) ->> 'products')::int > 0, 'reset reports what it removed');
select pg_temp.logout();

select is((select count(*)::int from public.products where tenant_id = pg_temp.id('a')) + (select count(*)::int from public.tanks where tenant_id = pg_temp.id('a')), 0, 'reset empties data and configuration');
select is((select count(*)::int from public.tenant_members where tenant_id = pg_temp.id('a')), 2, 'reset keeps the people');
select ok((select count(*) from public.tenant_modules where tenant_id = pg_temp.id('b')) > 0, 'other companies are untouched');

insert into public.platform_admins (user_id) values (pg_temp.id('owner'));
select pg_temp.as_server();
select is((public.control_delete_tenant(pg_temp.id('b')) ->> 'owner_accounts_released')::int, 1, 'permanent delete releases the exclusive owner');
select is((public.control_delete_tenant(pg_temp.id('a')) ->> 'owner_accounts_preserved')::int, 1, 'permanent delete preserves a shared owner');
select pg_temp.logout();
select ok(not exists (select 1 from public.tenants where id = pg_temp.id('b')), 'delete removes the company');

select ok(not exists (select 1 from auth.users where id = pg_temp.id('b_owner')), 'the exclusive owner login is gone');
select lives_ok($$ select pg_temp.new_user('bown@c.test') $$, 'the former owner email can register again');

-- The purge flag does not unlock anything for app users.
select pg_temp.login(pg_temp.id('owner'));
select set_config('app.tenant_purge', 'on', true);
select throws_ok($$ delete from public.audit_log $$, null, null, 'app users cannot delete audit rows');
select pg_temp.logout();

select * from finish();
rollback;
