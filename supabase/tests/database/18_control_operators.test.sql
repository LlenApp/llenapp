begin;
create extension if not exists pgtap with schema extensions;
select plan(5);
select ok(not has_function_privilege('anon', 'public.control_operator_allowed(uuid)', 'execute'),
  'Anonymous clients cannot check the operator allowlist');
select ok(not has_function_privilege('authenticated', 'public.control_operator_allowed(uuid)', 'execute'),
  'Tenant sessions cannot check the operator allowlist');
select ok(has_function_privilege('service_role', 'public.control_operator_allowed(uuid)', 'execute'),
  'The Control Edge Function can check current operator membership');

insert into auth.users (instance_id, id, aud, role, email)
values ('00000000-0000-0000-0000-000000000000', '1251725e-7496-465e-bfc7-39eb02b6b601',
        'authenticated', 'authenticated', 'control-operator@fixture.test');
insert into private.control_operators (user_id) values ('1251725e-7496-465e-bfc7-39eb02b6b601');

select ok(public.control_operator_allowed('1251725e-7496-465e-bfc7-39eb02b6b601'),
  'An enrolled operator is allowed');
delete from private.control_operators where user_id = '1251725e-7496-465e-bfc7-39eb02b6b601';
select ok(not public.control_operator_allowed('1251725e-7496-465e-bfc7-39eb02b6b601'),
  'Removing membership denies the same operator immediately');
select * from finish();
rollback;
