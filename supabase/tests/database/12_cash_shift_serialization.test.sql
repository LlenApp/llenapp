-- Cash shift mutations must lock the same row that blind close locks.
-- This is a structural regression test; a two-connection concurrency drill is
-- still required before production rollout.
begin;

create extension if not exists pgtap with schema extensions;

select plan(3);

select ok(
  pg_get_functiondef('private.require_open_shift(uuid,uuid)'::regprocedure) ~* 'for update of s',
  'A sale locks the open shift row before it can be recorded'
);

select ok(
  pg_get_functiondef('public.close_shift(uuid,numeric,numeric,numeric,numeric,numeric,text,text)'::regprocedure) ~* 'for update',
  'Blind close locks the shift row before calculating expected amounts'
);

select ok(
  pg_get_functiondef('public.add_cash_movement(uuid,text,text,numeric,text,text)'::regprocedure) ~* 'for update',
  'Cash movements lock the shift row before checking status and inserting'
);

select * from finish();
rollback;
