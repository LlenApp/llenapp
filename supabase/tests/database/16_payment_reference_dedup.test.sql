-- Payment references must be unique per tenant across POS and web orders.
begin;

create extension if not exists pgtap with schema extensions;

select plan(5);

select has_function('private', 'guard_duplicate_payment_reference', array[]::text[],
  'Shared payment reference guard trigger function exists');

select ok(
  exists (select 1 from pg_trigger where tgname = 'sale_payments_unique_reference' and not tgisinternal),
  'POS sale payments enforce reference uniqueness'
);

select ok(
  exists (select 1 from pg_trigger where tgname = 'order_payment_reports_unique_reference' and not tgisinternal),
  'Web order payment reports enforce reference uniqueness'
);

select ok(
  position('pg_advisory_xact_lock' in lower(pg_get_functiondef('private.guard_duplicate_payment_reference()'::regprocedure))) > 0,
  'Reference guard serializes concurrent attempts for the same tenant/reference'
);

select ok(
  position('order_payment_reports' in lower(pg_get_functiondef('private.guard_duplicate_payment_reference()'::regprocedure))) > 0
  and position('sale_payments' in lower(pg_get_functiondef('private.guard_duplicate_payment_reference()'::regprocedure))) > 0,
  'Reference guard checks both POS and web-order payment tables'
);

select * from finish();
rollback;
