-- Smart delete (delete when unused, archive when referenced), customer phone
-- & bottle editing, staff management, reserved slugs, and reset defaults.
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
  ('owner', pg_temp.new_user('owner8@c.test')),
  ('staff', pg_temp.new_user('staff8@c.test'));

select pg_temp.as_server();
select throws_ok(
  $$ select public.control_create_tenant('Reservada', 'login', pg_temp.id('owner'), 'pro') $$,
  '23514', null, 'reserved system slugs cannot be used by companies'
);
insert into ids values (
  't',
  public.control_create_tenant('Planta Ocho', 'planta-ocho', pg_temp.id('owner'), 'pro', null, null, null, null, 'water_plant')
);
select pg_temp.logout();

insert into public.tenant_members (tenant_id, user_id, role) values (pg_temp.id('t'), pg_temp.id('staff'), 'seller');

select pg_temp.login(pg_temp.id('owner'));

-- 1. Unused product is permanently deleted; used product is archived.
insert into ids values ('p_unused', (select id from public.products where tenant_id = pg_temp.id('t') and stock_mode = 'none' limit 1));
insert into ids values ('p_used', (select id from public.products where tenant_id = pg_temp.id('t') and stock_mode = 'units' limit 1));

select is(public.delete_or_archive_product(pg_temp.id('p_unused')), 'deleted', 'unused product is deleted');
select ok(not exists (select 1 from public.products where id = pg_temp.id('p_unused')), 'deleted product row is gone');

select public.adjust_stock(pg_temp.id('p_used'), 5, 'Conteo inicial');
select is(public.delete_or_archive_product(pg_temp.id('p_used')), 'archived', 'product with stock history is archived');
select is((select is_active from public.products where id = pg_temp.id('p_used')), false, 'archived product is inactive');

-- 2. Customer update (phone + bottles) and smart delete.
insert into ids values ('cust', public.create_customer(pg_temp.id('t'), '0412-111-2233', 'Pedro Perez'));
select lives_ok(
  $$ select public.update_customer(pg_temp.id('cust'), 'Pedro Modificado', '0414-999-8877', 'Av Bolivar', null, 'VIP', 10, 3, true) $$,
  'owner can update customer phone and bottles'
);
select is((select bottles_held from public.customers where id = pg_temp.id('cust')), 3, 'bottles_held updated');
select is(public.delete_or_archive_customer(pg_temp.id('cust')), 'deleted', 'unused customer is deleted');

-- 3. Tank smart delete: unused vs with water movement.
select pg_temp.logout();
insert into public.tanks (id, tenant_id, name, capacity_l, water_type) values
  ('30000000-0000-4000-a000-000000000001', pg_temp.id('t'), 'Crudo A', 1000, 'raw'),
  ('30000000-0000-4000-a000-000000000002', pg_temp.id('t'), 'Crudo B', 1000, 'raw');
select pg_temp.login(pg_temp.id('owner'));

select is(public.delete_or_archive_tank('30000000-0000-4000-a000-000000000001'), 'deleted', 'unused tank is deleted');
select public.record_cistern_fill('30000000-0000-4000-a000-000000000002', 500, 'Cisterna');
select is(public.delete_or_archive_tank('30000000-0000-4000-a000-000000000002'), 'archived', 'tank with movement is archived');

-- 4. Staff edit and removal.
select lives_ok(
  $$ select public.update_staff_member(pg_temp.id('t'), pg_temp.id('staff'), 'Carlos Reparto', 'seller', true, true) $$,
  'owner updates staff name and dispatch permission'
);
select lives_ok(
  $$ select public.remove_staff_member(pg_temp.id('t'), pg_temp.id('staff')) $$,
  'owner removes staff access cleanly'
);

select pg_temp.logout();

update public.tenants set settings = '{"payments":{"bank":"Banco viejo"}}'::jsonb where id = pg_temp.id('t');

-- 5. Reset re-seeds default cash register, slots and WhatsApp templates while keeping products/tanks empty.
select pg_temp.as_server();
select is(
  (public.control_reset_tenant(pg_temp.id('t')) ? 'products'),
  true,
  'tenant reset returns deleted counts'
);
-- Note: Test 13 verifies post-reset state after control_reset_tenant has committed in-transaction.
select ok(
  exists (select 1 from public.cash_registers where tenant_id = pg_temp.id('t'))
  and exists (select 1 from public.delivery_slots where tenant_id = pg_temp.id('t'))
  and (select count(*)::int from public.message_templates where tenant_id = pg_temp.id('t')) = 4
  and (select count(*)::int from public.products where tenant_id = pg_temp.id('t')) = 0,
  'tenant reset restores registers, slots and templates while emptying products'
);
select pg_temp.logout();
select ok(
  (select settings ? 'audit_reset_at' and not settings ? 'payments' from public.tenants where id = pg_temp.id('t')),
  'tenant reset forgets the old settings and sets the audit cutoff'
);
select is_empty(
  $$ select 1 from public.audit_log a join public.tenants t on t.id = a.tenant_id
     where t.id = pg_temp.id('t') and a.created_at >= (t.settings ->> 'audit_reset_at')::timestamptz $$,
  'the company opens with an empty history after a reset'
);

select * from finish();
rollback;
