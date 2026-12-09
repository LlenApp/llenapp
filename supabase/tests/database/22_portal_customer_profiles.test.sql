begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

create temporary table ids(key text primary key, id uuid not null default gen_random_uuid());
insert into ids(key) values ('one'), ('two'), ('buyer'), ('other'), ('unverified'), ('zone'), ('foreign_zone');
grant select on ids to authenticated, anon;
create function pg_temp.id(p_key text) returns uuid language sql stable as $$
  select id from ids where key = p_key
$$;
grant execute on function pg_temp.id(text) to authenticated, anon;

insert into auth.users (id, aud, role, email, email_confirmed_at)
values
  (pg_temp.id('buyer'), 'authenticated', 'authenticated', 'portal-one@fixture.test', now()),
  (pg_temp.id('other'), 'authenticated', 'authenticated', 'portal-two@fixture.test', now()),
  (pg_temp.id('unverified'), 'authenticated', 'authenticated', 'portal-unverified@fixture.test', null);

insert into public.tenants (id, slug, name) values
  (pg_temp.id('one'), 'profile-plant-one', 'Planta uno'),
  (pg_temp.id('two'), 'profile-plant-two', 'Planta dos');
insert into public.tenant_modules (tenant_id, module_code) values
  (pg_temp.id('one'), 'web_orders'), (pg_temp.id('two'), 'web_orders');
insert into public.delivery_zones (id, tenant_id, name) values
  (pg_temp.id('zone'), pg_temp.id('one'), 'Zona uno'),
  (pg_temp.id('foreign_zone'), pg_temp.id('two'), 'Zona dos');

select ok(not has_table_privilege('authenticated', 'private.portal_customer_profiles', 'SELECT'),
  'Customer profile rows are not directly exposed');
set local role anon;
select throws_ok(
  $$ select public.get_portal_customer_profile('profile-plant-one') $$,
  '42501', null, 'Guests cannot read saved profiles');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object(
  'sub', pg_temp.id('buyer'), 'role', 'authenticated', 'email', 'portal-one@fixture.test')::text, true);
select is(public.get_portal_customer_profile('profile-plant-one'), null::jsonb,
  'A new verified customer has no profile yet');
select lives_ok(
  $$ select public.save_portal_customer_profile('profile-plant-one', 'Ana Cliente', '04121234567',
    'V-12.345.678', 'Avenida habitual 100', pg_temp.id('zone')) $$, 'Customer saves a profile');
select is(public.get_portal_customer_profile('profile-plant-one') ->> 'document', 'V12345678', 'Document is normalized');
select is(public.get_portal_customer_profile('profile-plant-one') ->> 'phone', '584121234567', 'Telephone is normalized');
select is(public.get_portal_customer_profile('profile-plant-one') ->> 'address', 'Avenida habitual 100', 'Default address persists');
select is(public.get_portal_customer_profile('profile-plant-two'), null::jsonb, 'Profiles are scoped to the plant');
select throws_ok(
  $$ select public.save_portal_customer_profile('profile-plant-one', 'Ana Cliente', '04121234567',
    'V12345678', 'Avenida habitual 100', pg_temp.id('foreign_zone')) $$,
  '23514', null, 'Customer cannot select another plant’s zone');
select is(jsonb_array_length(public.get_my_context() -> 'memberships'), 0, 'Customer signup grants no plant role');
select set_config('request.jwt.claims', jsonb_build_object(
  'sub', pg_temp.id('other'), 'role', 'authenticated', 'email', 'portal-two@fixture.test')::text, true);
select is(public.get_portal_customer_profile('profile-plant-one'), null::jsonb, 'Another verified customer sees no private address');
select set_config('request.jwt.claims', jsonb_build_object(
  'sub', pg_temp.id('unverified'), 'role', 'authenticated', 'email', 'portal-unverified@fixture.test')::text, true);
select throws_ok(
  $$ select public.save_portal_customer_profile('profile-plant-one', 'Ana Cliente', '04121234567',
    'V12345678', 'Avenida habitual 100', null) $$, '42501', null, 'Unverified email cannot register a profile');
reset role;
update public.delivery_zones set is_active = false where id = pg_temp.id('zone');
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object(
  'sub', pg_temp.id('buyer'), 'role', 'authenticated', 'email', 'portal-one@fixture.test')::text, true);
select is(public.get_portal_customer_profile('profile-plant-one') ->> 'zone_id', null::text,
  'Inactive zone is cleared on read while keeping the address');

select * from finish();
rollback;
