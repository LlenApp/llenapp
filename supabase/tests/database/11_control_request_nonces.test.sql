-- Provider Control API signed-request nonce replay protection.
-- Run with: npm run test:db
begin;

create extension if not exists pgtap with schema extensions;

select plan(9);

select has_table('private', 'control_request_nonces',
  'Control request nonces are stored in a private table');

select has_function('public', 'control_consume_request_nonce',
  array['uuid', 'timestamp with time zone'],
  'The Edge Function has an atomic nonce-consumption RPC');

select ok(
  not has_function_privilege('anon', 'public.control_consume_request_nonce(uuid,timestamp with time zone)', 'EXECUTE'),
  'Anonymous clients cannot consume Control nonces'
);

select ok(
  not has_function_privilege('authenticated', 'public.control_consume_request_nonce(uuid,timestamp with time zone)', 'EXECUTE'),
  'Authenticated tenant users cannot consume Control nonces'
);

select ok(
  has_function_privilege('service_role', 'public.control_consume_request_nonce(uuid,timestamp with time zone)', 'EXECUTE'),
  'Only the service role is granted access to the nonce RPC'
);

create temp table nonce_test_ids (nonce uuid primary key);
insert into nonce_test_ids values (gen_random_uuid());

select is(
  public.control_consume_request_nonce((select nonce from nonce_test_ids), now() + interval '5 minutes'),
  true,
  'A fresh nonce is accepted'
);

select is(
  public.control_consume_request_nonce((select nonce from nonce_test_ids), now() + interval '5 minutes'),
  false,
  'A previously consumed nonce is rejected'
);

select is(
  public.control_consume_request_nonce(gen_random_uuid(), now() - interval '1 second'),
  false,
  'An expired nonce is rejected'
);

select is(
  public.control_consume_request_nonce(gen_random_uuid(), now() + interval '12 minutes'),
  false,
  'An expiry outside the allowed request window is rejected'
);

select * from finish();
rollback;
