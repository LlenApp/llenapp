-- Core security tests: tenant isolation, roles, audit log.
-- Run with: npm run test:db
begin;

create extension if not exists pgtap with schema extensions;

select plan(43);

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create function pg_temp.new_user(p_email text) returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated',
          p_email, jsonb_build_object('full_name', p_email));
  return v_id;
end $$;

create function pg_temp.login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

grant execute on all functions in schema pg_temp to authenticated, anon;

-- Fixture: two companies, each with owner/admin/seller.
create temp table ids (k text primary key, v uuid);
grant select, insert on ids to authenticated, service_role;
grant select on ids to anon;

insert into ids values
  ('super',    pg_temp.new_user('super@t.test')),
  ('a_owner',  pg_temp.new_user('a_owner@t.test')),
  ('a_admin',  pg_temp.new_user('a_admin@t.test')),
  ('a_seller', pg_temp.new_user('a_seller@t.test')),
  ('b_owner',  pg_temp.new_user('b_owner@t.test')),
  ('outsider', pg_temp.new_user('outsider@t.test'));

create function pg_temp.id(p_k text) returns uuid language sql stable as
  $$ select v from ids where k = p_k $$;
grant execute on function pg_temp.id(text) to authenticated, anon;

-- Tenants are created through the control API (server key only).
select set_config('role', 'service_role', true);
insert into ids values
  ('tenant_a', public.control_create_tenant('Planta A', 'planta-a', pg_temp.id('a_owner'), 'base')),
  ('tenant_b', public.control_create_tenant('Planta B', 'planta-b', pg_temp.id('b_owner'), 'base'));
select set_config('role', 'postgres', true);

update public.tenant_members set pin_hash = extensions.crypt('1234', extensions.gen_salt('bf'))
where user_id = pg_temp.id('a_owner');

insert into public.tenant_members (tenant_id, user_id, role) values
  (pg_temp.id('tenant_a'), pg_temp.id('a_admin'), 'admin'),
  (pg_temp.id('tenant_a'), pg_temp.id('a_seller'), 'seller');

-- ---------------------------------------------------------------------
-- 1. Every public table has RLS enabled
-- ---------------------------------------------------------------------
select is_empty(
  $$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity $$,
  'RLS is enabled on every table in public'
);

-- ---------------------------------------------------------------------
-- 2. Profiles are created automatically
-- ---------------------------------------------------------------------
select is(
  (select full_name from public.profiles where id = pg_temp.id('a_owner')),
  'a_owner@t.test',
  'Profile is created when an auth user is created'
);

-- ---------------------------------------------------------------------
-- 3. Tenant isolation (owner of A)
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('a_owner'));

select results_eq(
  'select id from public.tenants',
  array[pg_temp.id('tenant_a')],
  'Owner A sees only company A'
);
select is_empty(
  $$ select 1 from public.tenant_modules where tenant_id = pg_temp.id('tenant_b') $$,
  'Owner A cannot see modules of company B'
);
select is_empty(
  $$ select 1 from public.tenant_members where tenant_id = pg_temp.id('tenant_b') $$,
  'Owner A cannot see staff of company B'
);
select is_empty(
  $$ select 1 from public.audit_log where tenant_id = pg_temp.id('tenant_b') $$,
  'Owner A cannot see audit rows of company B'
);
select is_empty(
  $$ select 1 from public.profiles where id = pg_temp.id('b_owner') $$,
  'Owner A cannot see profiles of company B'
);
select is(
  (select count(*)::int from public.tenant_members),
  3,
  'Owner A sees the 3 members of company A'
);
select isnt_empty(
  $$ select 1 from public.audit_log where tenant_id = pg_temp.id('tenant_a') $$,
  'Owner A can read the audit log of company A'
);

-- Writes on another company silently affect nothing.
update public.tenants set name = 'Hackeada' where id = pg_temp.id('tenant_b');
select pg_temp.logout();
select is(
  (select name from public.tenants where id = pg_temp.id('tenant_b')),
  'Planta B',
  'Owner A cannot rename company B'
);

-- ---------------------------------------------------------------------
-- 4. Owner can edit allowed columns only
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('a_owner'));
update public.tenants set name = 'Planta A Renombrada' where id = pg_temp.id('tenant_a');
select is(
  (select name from public.tenants where id = pg_temp.id('tenant_a')),
  'Planta A Renombrada',
  'Owner can rename their company'
);
select throws_ok(
  $$ update public.tenants set is_active = false where id = pg_temp.id('tenant_a') $$,
  '42501', null,
  'Owner cannot change is_active (column not granted)'
);
select throws_ok(
  $$ update public.tenants set slug = 'otro' where id = pg_temp.id('tenant_a') $$,
  '42501', null,
  'Owner cannot change the slug'
);
select throws_ok(
  $$ select pin_hash from public.tenant_members $$,
  '42501', null,
  'pin_hash is never readable through the API'
);
select throws_ok(
  $$ insert into public.tenant_modules (tenant_id, module_code)
     values (pg_temp.id('tenant_a'), 'fiscal') $$,
  '42501', null,
  'Owner cannot enable modules by writing the table directly'
);
select throws_ok(
  $$ insert into public.tenant_members (tenant_id, user_id, role)
     values (pg_temp.id('tenant_a'), pg_temp.id('outsider'), 'owner') $$,
  '42501', null,
  'Members cannot be inserted directly, only through the RPC'
);
select throws_ok(
  $$ select public.control_create_tenant('X', 'xxx', pg_temp.id('a_owner'), 'base') $$,
  '42501', null,
  'Owner cannot create companies'
);
select pg_temp.logout();

-- ---------------------------------------------------------------------
-- 5. Seller has a narrow view
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('a_seller'));
select results_eq(
  'select user_id from public.tenant_members',
  array[pg_temp.id('a_seller')],
  'Seller sees only their own membership row'
);
select is_empty('select 1 from public.audit_log', 'Seller cannot read the audit log');
update public.tenants set name = 'Vendedor' where id = pg_temp.id('tenant_a');
select pg_temp.logout();
select is(
  (select name from public.tenants where id = pg_temp.id('tenant_a')),
  'Planta A Renombrada',
  'Seller cannot rename the company'
);

-- ---------------------------------------------------------------------
-- 6. Outsider and anonymous see nothing
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('outsider'));
select is_empty('select 1 from public.tenants', 'User without company sees no companies');
select is(
  public.get_my_context() -> 'memberships',
  '[]'::jsonb,
  'User without company has no memberships'
);
select pg_temp.logout();

set local role anon;
select throws_ok('select 1 from public.tenants', '42501', null, 'Anonymous cannot read tenants');
select throws_ok('select public.get_my_context()', '42501', null, 'Anonymous cannot call RPCs');
reset role;

-- ---------------------------------------------------------------------
-- 7. Staff management rules (upsert_tenant_member)
-- ---------------------------------------------------------------------
select pg_temp.login(pg_temp.id('a_admin'));
select throws_ok(
  $$ select public.upsert_tenant_member(pg_temp.id('tenant_a'), pg_temp.id('outsider'), 'owner') $$,
  '42501', null,
  'Admin cannot create an owner'
);
select throws_ok(
  $$ select public.upsert_tenant_member(pg_temp.id('tenant_a'), pg_temp.id('a_owner'), 'seller') $$,
  '42501', null,
  'Admin cannot demote the owner'
);
select throws_ok(
  $$ select public.upsert_tenant_member(pg_temp.id('tenant_a'), pg_temp.id('a_admin'), 'owner') $$,
  '42501', null,
  'Nobody can change their own role'
);
select lives_ok(
  $$ select public.upsert_tenant_member(pg_temp.id('tenant_a'), pg_temp.id('outsider'), 'seller', true) $$,
  'Admin can add a seller'
);
select throws_ok(
  $$ select public.upsert_tenant_member(pg_temp.id('tenant_b'), pg_temp.id('a_seller'), 'seller') $$,
  '42501', null,
  'Admin of A cannot add staff to company B'
);
select throws_ok(
  $$ select public.upsert_tenant_member(pg_temp.id('tenant_a'), pg_temp.id('b_owner'), 'seller') $$,
  '42501', null,
  'Admin of A cannot add a person who belongs to company B'
);
select throws_ok(
  $$ select public.update_staff_member(pg_temp.id('tenant_a'), pg_temp.id('b_owner'), 'Hackeado', 'seller', false, true) $$,
  'P0002', null,
  'Admin of A cannot edit a person outside the company'
);
select pg_temp.logout();

-- Someone who works for both companies keeps control of their own name.
insert into public.tenant_members (tenant_id, user_id, role)
values (pg_temp.id('tenant_a'), pg_temp.id('b_owner'), 'seller');
select pg_temp.login(pg_temp.id('a_admin'));
select throws_ok(
  $$ select public.update_staff_member(pg_temp.id('tenant_a'), pg_temp.id('b_owner'), 'Hackeado', 'seller', false, true) $$,
  '42501', null,
  'Admin of A cannot rename a person shared with company B'
);
select lives_ok(
  $$ select public.update_staff_member(pg_temp.id('tenant_a'), pg_temp.id('b_owner'), 'b_owner@t.test', 'seller', true, true) $$,
  'Admin of A can still change permissions of a shared person'
);
select pg_temp.logout();
delete from public.tenant_members where tenant_id = pg_temp.id('tenant_a') and user_id = pg_temp.id('b_owner');

select pg_temp.login(pg_temp.id('a_seller'));
select throws_ok(
  $$ select public.upsert_tenant_member(pg_temp.id('tenant_a'), pg_temp.id('b_owner'), 'seller') $$,
  '42501', null,
  'Seller cannot manage staff'
);
select pg_temp.logout();

-- Deactivated member loses access immediately.
update public.tenant_members set is_active = false where user_id = pg_temp.id('outsider');
select pg_temp.login(pg_temp.id('outsider'));
select is_empty('select 1 from public.tenants', 'Deactivated member sees no companies');
select pg_temp.logout();

-- ---------------------------------------------------------------------
-- 8. Modules
-- ---------------------------------------------------------------------
select ok(
  private.module_enabled(pg_temp.id('tenant_a'), 'pos')
  and private.module_enabled(pg_temp.id('tenant_a'), 'web_orders'),
  'New companies get POS and web orders in the single plan'
);

select set_config('role', 'service_role', true);
select lives_ok(
  $$ select public.control_set_module(pg_temp.id('tenant_a'), 'web_orders', true) $$,
  'The control API can enable a module'
);
select throws_ok(
  $$ select public.control_set_module(pg_temp.id('tenant_a'), 'core', false) $$,
  '23514', null,
  'Core module cannot be disabled'
);
select set_config('role', 'postgres', true);

select ok(private.module_enabled(pg_temp.id('tenant_a'), 'web_orders'), 'Module is now enabled');

select pg_temp.login(pg_temp.id('a_owner'));
select ok(
  (public.get_my_context() -> 'memberships' -> 0 -> 'modules') ? 'web_orders',
  'get_my_context lists enabled modules'
);
select pg_temp.logout();

-- ---------------------------------------------------------------------
-- 9. Audit log is append-only and never stores secrets
-- ---------------------------------------------------------------------
select throws_ok(
  'update public.audit_log set action = ''DELETE''',
  '42501', null,
  'Even the database owner cannot edit the audit log'
);
select throws_ok(
  'delete from public.audit_log',
  '42501', null,
  'Even the database owner cannot delete from the audit log'
);
select is_empty(
  $$ select 1 from public.audit_log where old_data ? 'pin_hash' or new_data ? 'pin_hash' $$,
  'Audit log never stores PIN hashes'
);

select * from finish();
rollback;
