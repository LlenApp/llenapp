-- Quality checks and maintenance.
begin;

create extension if not exists pgtap with schema extensions;

select plan(12);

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
  ('owner', pg_temp.new_user('qo@t.test')), ('seller', pg_temp.new_user('qs@t.test')),
  ('station', pg_temp.new_user('qd@t.test')), ('other', pg_temp.new_user('qx@t.test')),
  ('t', gen_random_uuid()), ('t2', gen_random_uuid());
insert into public.tenants (id, name, slug) values (pg_temp.id('t'), 'Calidad', 'calidad-t'), (pg_temp.id('t2'), 'Otra', 'calidad-o');
insert into public.tenant_modules (tenant_id, module_code)
select pg_temp.id('t'), code from public.modules where tier in ('base', 'pro');
insert into public.tenant_modules (tenant_id, module_code)
select pg_temp.id('t2'), code from public.modules where tier = 'base';
insert into public.tenant_members (tenant_id, user_id, role) values
  (pg_temp.id('t'), pg_temp.id('owner'), 'owner'), (pg_temp.id('t'), pg_temp.id('seller'), 'seller'),
  (pg_temp.id('t'), pg_temp.id('station'), 'station'), (pg_temp.id('t2'), pg_temp.id('other'), 'owner');
insert into ids select 'task', id from public.maintenance_tasks where tenant_id = pg_temp.id('t') and every_days = 30;

select is((select count(*)::int from public.maintenance_tasks where tenant_id = pg_temp.id('t')), 6,
  'New companies get the typical maintenance tasks');

select pg_temp.login(pg_temp.id('seller'));
select lives_ok($$ insert into public.quality_checks (tenant_id, point, tds_ppm, ph) values (pg_temp.id('t'), 'Salida ósmosis', 18, 7.1) $$,
  'A seller records a quality check');
select throws_ok($$ insert into public.quality_checks (tenant_id, point) values (pg_temp.id('t'), 'Vacío') $$, '23514', null,
  'A check needs at least one measurement');
select throws_ok($$ update public.quality_checks set ph = 7 $$, '42501', null, 'Quality checks cannot be edited');
select lives_ok($$ select public.complete_maintenance(pg_temp.id('task'), 'Cambiado') $$, 'A seller marks maintenance as done');
update public.maintenance_tasks set every_days = 1 where id = pg_temp.id('task');
select pg_temp.logout();
select is((select every_days from public.maintenance_tasks where id = pg_temp.id('task')), 30,
  'A seller cannot change the task list (the update touches nothing)');

select isnt((select last_done_at from public.maintenance_tasks where id = pg_temp.id('task')), null, 'Task remembers when it was done');
select is((select count(*)::int from public.maintenance_logs where task_id = pg_temp.id('task')), 1, 'Each completion is logged');

select pg_temp.login(pg_temp.id('station'));
select is_empty('select 1 from public.quality_checks', 'The plant laptop (station) does not see quality records');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('owner'));
select lives_ok($$ update public.maintenance_tasks set every_days = 45 where id = pg_temp.id('task') $$, 'Owner edits a task');
select pg_temp.logout();

select pg_temp.login(pg_temp.id('other'));
select is_empty('select 1 from public.maintenance_tasks', 'Another company (without Pro) sees no tasks');
select throws_ok($$ select public.complete_maintenance(pg_temp.id('task')) $$, '42501', null, 'Another company cannot log maintenance');
select pg_temp.logout();

select * from finish();
rollback;
