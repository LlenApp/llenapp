-- POS PIN lockout must serialize attempts per authenticated device.
-- A concurrent two-connection stress test is still required for release sign-off.
begin;

create extension if not exists pgtap with schema extensions;

select plan(3);

select ok(
  position('for update' in lower(pg_get_functiondef('public.pos_unlock(uuid,text)'::regprocedure))) > 0,
  'PIN unlock locks the authenticated device membership row'
);

select ok(
  position('count(*)' in lower(pg_get_functiondef('public.pos_unlock(uuid,text)'::regprocedure))) > 0
  and position('private.pin_attempts' in lower(pg_get_functiondef('public.pos_unlock(uuid,text)'::regprocedure))) > 0,
  'PIN unlock checks the recent failed-attempt count'
);

select ok(
  position('insert into private.pin_attempts' in lower(pg_get_functiondef('public.pos_unlock(uuid,text)'::regprocedure))) > 0,
  'PIN unlock records each attempt while holding the device lock'
);

select * from finish();
rollback;
