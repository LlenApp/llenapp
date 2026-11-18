-- Platform tools: reset / delete a company, manage its people.
begin;

create extension if not exists pgtap with schema extensions;

select plan(16);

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
create function pg_temp.logout() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create temp table ids (k text primary key, v uuid);
grant select on ids to authenticated;
create function pg_temp.id(p_k text) returns uuid language sql stable as $$ select v from ids where k = p_k $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into ids values
  ('dev', pg_temp.new_user('dev@p.test')), ('owner', pg_temp.new_user('own@p.test')),
  ('new_owner', pg_temp.new_user('new@p.test')), ('a', gen_random_uuid()), ('b', gen_random_uuid());
insert into public.platform_admins (user_id) values (pg_temp.id('dev'));
insert into public.tenants (id, name, slug) values (pg_temp.id('a'), 'Empresa A', 'empresa-a'), (pg_temp.id('b'), 'Empresa B', 'empresa-b');
insert into public.tenant_modules (tenant_id, module_code) select t, code from public.modules, unnest(array[pg_temp.id('a'), pg_temp.id('b')]) t where tier = 'base' and code <> 'cash';
insert into public.tenant_members (tenant_id, user_id, role) values
  (pg_temp.id('a'), pg_temp.id('owner'), 'owner'), (pg_temp.id('a'), pg_temp.id('dev'), 'owner'), (pg_temp.id('b'), pg_temp.id('owner'), 'owner');

-- Some data in A (and in B, which must stay untouched).
select private.apply_water_template(pg_temp.id('a'), true);
select private.apply_water_template(pg_temp.id('b'), false);
insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source) values (pg_temp.id('a'), current_date, 100, 'manual'), (pg_temp.id('b'), current_date, 100, 'manual');
update public.tenants set settings = '{"customers": {"reminder_days": 9}}' where id = pg_temp.id('a');
select private.next_number(pg_temp.id('a'), 'sale');
insert into public.tanks (tenant_id, name, capacity_l, water_type, level_l) values
  (pg_temp.id('a'), 'F1', 1000, 'filtered', 900), (pg_temp.id('b'), 'F1', 1000, 'filtered', 900);

-- A sale in A, made by its owner.
select pg_temp.login(pg_temp.id('owner'));
select public.create_sale(pg_temp.id('a'), gen_random_uuid(),
  (select jsonb_build_array(jsonb_build_object('product_id', id, 'qty', 1)) from public.products where tenant_id = pg_temp.id('a') and is_active order by sort_order limit 1),
  (select jsonb_build_array(jsonb_build_object('method', 'cash_usd', 'amount', 10))), 9);
select pg_temp.logout();

select ok((select count(*) from public.sales where tenant_id = pg_temp.id('a')) = 1, 'company A has a sale');

-- Normal owners cannot use the platform tools nor purge by setting the flag.
select pg_temp.login(pg_temp.id('owner'));
select throws_ok($$ select public.platform_reset_tenant(pg_temp.id('a'), 'empresa-a') $$, '42501', null, 'an owner cannot reset a company');
select throws_ok($$ select public.platform_tenant_members(pg_temp.id('a')) $$, '42501', null, 'an owner cannot list people with emails');
select set_config('app.tenant_purge', 'on', true);
select throws_ok($$ delete from public.audit_log where tenant_id = pg_temp.id('a') $$, null, null, 'the purge flag does not unlock deletes for API roles');
select set_config('app.tenant_purge', '', true);
select pg_temp.logout();

-- The platform admin resets A.
select pg_temp.login(pg_temp.id('dev'));
select throws_ok($$ select public.platform_reset_tenant(pg_temp.id('a'), 'empresa-b') $$, '23514', null, 'the slug must match to confirm');
select ok((public.platform_reset_tenant(pg_temp.id('a'), ' Empresa-A ') ->> 'sales')::int = 1, 'reset reports the removed sales');
select is(jsonb_array_length(public.platform_tenant_members(pg_temp.id('a'))), 2, 'people are kept after a reset');
select pg_temp.logout();

select is((select count(*)::int from public.sales where tenant_id = pg_temp.id('a')), 0, 'sales of A are gone');
select is((select count(*)::int from public.products where tenant_id = pg_temp.id('a')) + (select count(*)::int from public.tanks where tenant_id = pg_temp.id('a')), 0, 'products and tanks of A are gone');
select is((select settings from public.tenants where id = pg_temp.id('a')), '{}'::jsonb, 'settings of A are back to defaults');
select is((select count(*)::int from public.audit_log where tenant_id = pg_temp.id('a')), 1, 'only the reset itself stays in the audit log');
select is(private.next_number(pg_temp.id('a'), 'sale'), 1::bigint, 'numbering starts at 1 again');
select ok((select count(*) from public.products where tenant_id = pg_temp.id('b')) > 0, 'company B is untouched');

-- Owner handover and removing the developer.
select pg_temp.login(pg_temp.id('dev'));
select public.platform_set_owner(pg_temp.id('a'), pg_temp.id('new_owner'));
select public.platform_remove_member(pg_temp.id('a'), pg_temp.id('dev'));
select is((select string_agg(role::text, ',' order by role) from public.tenant_members where tenant_id = pg_temp.id('a') and user_id in (pg_temp.id('new_owner'), pg_temp.id('dev'))), 'owner', 'new owner added and developer removed');

-- Deleting B removes the company completely.
select public.platform_delete_tenant(pg_temp.id('b'), 'empresa-b');
select pg_temp.logout();
select ok(not exists (select 1 from public.tenants where id = pg_temp.id('b')), 'company B is deleted');
select is((select count(*)::int from public.products where tenant_id = pg_temp.id('b')), 0, 'its products are gone');

select * from finish();
rollback;
