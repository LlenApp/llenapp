begin;
create extension if not exists pgtap with schema extensions;

select plan(1);

select is(
  to_regprocedure('public.sync_offline_sale(uuid,uuid,timestamptz,jsonb,jsonb,numeric,numeric,numeric,date,text,text,text,uuid,uuid)'),
  null::regprocedure,
  'The legacy upload RPC is retired'
);

select * from finish();
rollback;
