-- Absolute inventory adjustments must lock the product before reading stock.
-- This guards the locking contract; two-connection integration testing remains
-- required to validate concurrent adjustments end to end.
begin;

create extension if not exists pgtap with schema extensions;

select plan(2);

select ok(
  position('for update' in lower(pg_get_functiondef('public.adjust_stock(uuid,numeric,text)'::regprocedure))) > 0,
  'Stock adjustment locks the product row before reading its current quantity'
);

select ok(
  position('private.move_stock' in lower(pg_get_functiondef('public.adjust_stock(uuid,numeric,text)'::regprocedure))) > 0,
  'Stock adjustment delegates the locked delta to the atomic movement function'
);

select * from finish();
rollback;
