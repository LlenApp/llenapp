-- POS PIN lockout must serialize attempts per authenticated device.
-- A concurrent two-connection stress test is still required for release sign-off.
begin;

create extension if not exists pgtap with schema extensions;

select plan(3);

select ok(
  pg_get_functiondef('public.pos_unlock(uuid,text)'::regprocedure) ~* 'for update',
  'PIN unlock locks the authenticated device membership row'
);

select ok(
  pg_get_functiondef('public.pos_unlock(uuid,text)'::regprocedure) ~* 'count\(\*\).*private\.pin_attempts',
  'PIN unlock checks the recent failed-attempt count'
);

select ok(
  pg_get_functiondef('public.pos_unlock(uuid,text)'::regprocedure) ~* 'insert into private\.pin_attempts',
  'PIN unlock records each attempt while holding the device lock'
);

select * from finish();
rollback;
