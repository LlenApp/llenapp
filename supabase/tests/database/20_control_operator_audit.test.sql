begin;
create extension if not exists pgtap with schema extensions;
select plan(5);
select ok(not has_function_privilege('authenticated', 'public.control_begin_operator_action(uuid,text,uuid)', 'execute'),
  'Authenticated members cannot add operator audit entries');
select ok(not has_table_privilege('service_role', 'private.control_operator_actions', 'update'),
  'Service role cannot rewrite recorded Control actions directly');
select throws_ok($$select public.control_begin_operator_action('c6743240-19a2-43c8-93d5-02169984422f','reset_tenant',null)$$,
  '42501', null, 'An unlisted operator cannot begin a privileged action');

insert into auth.users (instance_id, id, aud, role, email)
values ('00000000-0000-0000-0000-000000000000', 'c6743240-19a2-43c8-93d5-02169984422f',
        'authenticated', 'authenticated', 'operator-audit@fixture.test');
insert into private.control_operators values ('c6743240-19a2-43c8-93d5-02169984422f', now());
create temp table audit_fixture as
select public.control_begin_operator_action('c6743240-19a2-43c8-93d5-02169984422f', 'reset_tenant', null) as event_id;
select is((select operator_id::text from private.control_operator_actions where id = (select event_id from audit_fixture)),
  'c6743240-19a2-43c8-93d5-02169984422f', 'Attempt is tied to the authorized operator');
select public.control_finish_operator_action((select event_id from audit_fixture), 400);
select public.control_finish_operator_action((select event_id from audit_fixture), 200);
select is((select http_status from private.control_operator_actions where id = (select event_id from audit_fixture)),
  400, 'A recorded result cannot be replaced by a later call');
select * from finish();
rollback;
