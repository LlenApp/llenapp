begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

create temp table ids(k text primary key, v uuid default gen_random_uuid());
insert into ids(k) values ('plant'), ('neighbor'), ('owner'), ('buyer'), ('adjustment');
grant select on ids to authenticated, service_role;
create function pg_temp.id(k1 text) returns uuid language sql stable as $$
  select v from ids where k = k1
$$;
grant execute on function pg_temp.id(text) to authenticated, service_role;

insert into auth.users (id, aud, role, email, email_confirmed_at)
values (pg_temp.id('owner'), 'authenticated', 'authenticated', 'reset-owner@fixture.test', now()),
       (pg_temp.id('buyer'), 'authenticated', 'authenticated', 'reset-buyer@fixture.test', now());
insert into public.tenants (id, slug, name) values
  (pg_temp.id('plant'), 'delivery-reset-target', 'Planta de entrega'),
  (pg_temp.id('neighbor'), 'delivery-reset-neighbor', 'Otra planta');
insert into public.tenant_modules (tenant_id, module_code)
select pg_temp.id('plant'), code from public.modules where code in ('pos', 'cash', 'customers', 'web_orders');
insert into public.tenant_members (tenant_id, user_id, role)
values (pg_temp.id('plant'), pg_temp.id('owner'), 'owner');
insert into public.customers (tenant_id, phone, name, identity_document)
values (pg_temp.id('plant'), '584121234567', 'Cliente de prueba', 'V12345678'),
       (pg_temp.id('neighbor'), '584121234567', 'Cliente de otra planta', 'V12345678');
insert into private.portal_customer_profiles (tenant_id, user_id, identity_document, name, phone, address, customer_id)
select tenant_id, pg_temp.id('buyer'), identity_document, name, phone, 'Dirección de prueba', id
from public.customers where tenant_id in (pg_temp.id('plant'), pg_temp.id('neighbor'));
insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source)
values (pg_temp.id('plant'), private.tenant_today(pg_temp.id('plant')), 100, 'bcv');
insert into public.products (tenant_id, name, price_usd, stock_mode)
values (pg_temp.id('plant'), 'Recarga de prueba', 1, 'none');
insert into ids select 'register', id from public.cash_registers where tenant_id = pg_temp.id('plant');

select set_config('request.jwt.claims', jsonb_build_object(
  'sub', pg_temp.id('owner'), 'role', 'authenticated')::text, true);
set local role authenticated;
select public.open_shift(pg_temp.id('plant'), pg_temp.id('register'), 0, 0);
select public.record_cash_adjustment(pg_temp.id('adjustment'),
  (select id from public.cash_shifts where tenant_id = pg_temp.id('plant')),
  null, null, 'cash_ves', 50, 'Fondo de prueba');
select throws_ok(
  $$ select public.control_reset_tenant(pg_temp.id('plant')) $$,
  '42501', null, 'A plant owner cannot invoke the platform reset RPC directly');
reset role;

create temp table reset_result(result jsonb);
grant insert on reset_result to service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
insert into reset_result select public.control_reset_tenant(pg_temp.id('plant'));
reset role;
select is((select (result ->> 'portal_customer_profiles')::int from reset_result), 1, 'Reset reports removed portal profiles');
select is((select (result ->> 'cash_adjustments')::int from reset_result), 1, 'Reset reports removed financial adjustments');
select is((select count(*) from private.portal_customer_profiles where tenant_id = pg_temp.id('plant')), 0::bigint, 'Target profiles are gone');
select is((select count(*) from private.portal_customer_profiles where tenant_id = pg_temp.id('neighbor')), 1::bigint, 'Other plant profiles are preserved');
select is((select count(*) from public.cash_adjustments where tenant_id = pg_temp.id('plant')), 0::bigint, 'Target adjustments are gone');
select is((select count(*) from public.customers where tenant_id = pg_temp.id('plant')), 0::bigint, 'Target directory is empty');
select is((select count(*) from auth.users where id in (pg_temp.id('buyer'), pg_temp.id('owner'))), 2::bigint, 'Auth accounts are preserved');
select is((select count(*) from public.tenant_members where tenant_id = pg_temp.id('plant')), 1::bigint, 'Owner access is preserved');
select is((select count(*) from public.cash_registers where tenant_id = pg_temp.id('plant') and is_active), 1::bigint, 'Default register is restored');
select ok((select settings ? 'audit_reset_at' from public.tenants where id = pg_temp.id('plant')), 'The reset records the audit cutoff');

select * from finish();
rollback;
