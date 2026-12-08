begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

create temporary table ids(k text primary key, v uuid default gen_random_uuid());
insert into ids(k) values ('plant'), ('other_plant'), ('buyer'), ('pending'), ('conflict'), ('owner'), ('other_owner'), ('product');
grant select, insert on ids to authenticated;
create function pg_temp.id(p_key text) returns uuid language sql stable as $$
  select v from ids where k = p_key
$$;
create function pg_temp.login(p_key text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object(
    'sub', pg_temp.id(p_key), 'role', 'authenticated', 'email', p_key || '@directory.test')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
grant execute on all functions in schema pg_temp to authenticated;

insert into auth.users (id, aud, role, email, email_confirmed_at)
select v, 'authenticated', 'authenticated', k || '@directory.test', now() from ids
where k in ('buyer', 'pending', 'conflict', 'owner', 'other_owner');
insert into public.tenants (id, slug, name) values
  (pg_temp.id('plant'), 'directory-link-a', 'Planta A'),
  (pg_temp.id('other_plant'), 'directory-link-b', 'Planta B');
insert into public.tenant_modules (tenant_id, module_code)
select v, code from ids cross join public.modules where k in ('plant', 'other_plant')
and code in ('pos', 'delivery', 'customers', 'web_orders');
insert into public.tenant_members (tenant_id, user_id, role) values
  (pg_temp.id('plant'), pg_temp.id('owner'), 'owner'),
  (pg_temp.id('other_plant'), pg_temp.id('other_owner'), 'owner');
insert into public.customers (tenant_id, phone, name, address) values
  (pg_temp.id('plant'), '584121234568', 'Ficha existente', 'Calle de oficina 123');
insert into ids select 'existing', id from public.customers where tenant_id = pg_temp.id('plant') and phone = '584121234568';
insert into public.products (id, tenant_id, name, price_usd, stock_mode, web_enabled)
values (pg_temp.id('product'), pg_temp.id('plant'), 'Recarga', 1, 'none', true);
update public.delivery_slots set is_active = false where tenant_id = pg_temp.id('plant');

select pg_temp.login('buyer');
select lives_ok(
  $$ select public.save_portal_customer_profile('directory-link-a','Comprador nuevo','04121234567','V12345678','Dirección privada 10',null) $$,
  'A new verified profile creates a directory entry');
select lives_ok(
  $$ select public.save_portal_customer_profile('directory-link-a','Comprador nuevo','04121234567','V12345678','Otra habitual 20',null) $$,
  'Saving again does not create another entry');
select throws_ok(
  $$ select public.find_order_customer_by_document(pg_temp.id('plant'), 'V12345678') $$,
  '42501', null, 'Buyer cannot search the staff directory');
reset role;
select is((select count(*) from public.customers where tenant_id = pg_temp.id('plant') and identity_document = 'V12345678'), 1::bigint,
  'A registered document has exactly one directory record');

select pg_temp.login('pending');
select lives_ok(
  $$ select public.save_portal_customer_profile('directory-link-a','Cliente del portal','04121234568','V12345679','Dirección del portal 21',null) $$,
  'A phone match can save its own private profile');
reset role;
select is((select customer_id from private.portal_customer_profiles where user_id = pg_temp.id('pending')), null::uuid,
  'A matching phone does not link an existing record without confirmation');
select is((select address from public.customers where id = pg_temp.id('existing')), 'Calle de oficina 123',
  'Profile input does not overwrite an existing staff address');

select pg_temp.login('owner');
select is((public.find_order_customer_by_document(pg_temp.id('plant'), 'V-12.345.679') ->> 'id')::uuid, pg_temp.id('existing'),
  'Staff lookup offers the existing record for an unambiguous phone match');
select is((public.find_order_customer_by_document(pg_temp.id('plant'), 'V-12.345.679') ->> 'identity_pending')::boolean, true,
  'The provisional document is marked pending');
select lives_ok(
  $$ select public.confirm_customer_portal_link(pg_temp.id('existing'), pg_temp.id('pending')) $$,
  'Owner can confirm the matching existing record');
select is((public.find_order_customer_by_document(pg_temp.id('plant'), 'V12345679') ->> 'identity_pending')::boolean, false,
  'The document now points to the confirmed record');
select public.update_customer(pg_temp.id('existing'), 'Ficha existente', '04121234560', 'Calle de oficina 123');
insert into ids select 'order', (public.create_staff_order_for_customer(pg_temp.id('plant'), pg_temp.id('existing'),
  'Cliente del portal', 'Dirección alternativa 33', null, null,
  (public.get_web_catalog('directory-link-a') ->> 'today')::date,
  jsonb_build_array(jsonb_build_object('product_id', pg_temp.id('product'), 'qty', 1))) ->> 'id')::uuid;
select is((select customer_id from public.orders where id = pg_temp.id('order')), pg_temp.id('existing'),
  'Manual order references the selected customer ID');
select is((select phone from public.orders where id = pg_temp.id('order')), '584121234560',
  'Manual order uses the current telephone from the selected record');
reset role;

select pg_temp.login('conflict');
select lives_ok(
  $$ select public.save_portal_customer_profile('directory-link-a','Otro comprador','04121234569','V12345678','Otra casa 22',null) $$,
  'A claimed document can be reviewed without overwriting the existing record');
select throws_ok(
  $$ select public.place_web_order('directory-link-a','04121234569','Otro comprador','Otra casa 22',null,null,
    (public.get_web_catalog('directory-link-a') ->> 'today')::date,
    jsonb_build_array(jsonb_build_object('product_id', pg_temp.id('product'), 'qty', 1))) $$,
  '23514', null, 'Checkout cannot create a duplicate via a conflicting phone');
reset role;

select pg_temp.login('other_owner');
select is(public.find_order_customer_by_document(pg_temp.id('other_plant'), 'V12345678'), null::jsonb,
  'Another plant cannot find the first plant’s customer');
select throws_ok(
  $$ select public.confirm_customer_portal_link(pg_temp.id('existing'), pg_temp.id('pending')) $$,
  '42501', null, 'Another plant cannot confirm the link');
reset role;
select * from finish();
rollback;
