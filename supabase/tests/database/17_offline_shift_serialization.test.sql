begin;
create extension if not exists pgtap with schema extensions;

select plan(1);

with definition as (
  select lower(pg_get_functiondef(
    'public.sync_offline_sale(uuid,uuid,timestamptz,jsonb,jsonb,numeric,numeric,numeric,date,text,text,text,uuid,uuid)'::regprocedure
  )) as source
)
select ok(
  position('for update of s' in source) > 0
    and position('for update of s' in source) < position('private.record_sale(' in source),
  'Queued sales lock the original shift before recording the sale'
)
from definition;

select * from finish();
rollback;
