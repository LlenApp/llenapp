-- Payment references must be unique per tenant across POS and web orders.
begin;

create extension if not exists pgtap with schema extensions;

select plan(7);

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

-- Exercise the trigger with isolated rows while it checks the application tables.
create temp table sale_payments (
  id bigint primary key,
  tenant_id uuid not null,
  sale_id uuid not null,
  method text not null,
  currency text not null,
  amount numeric not null,
  reference text
);
create trigger fixture_payment_reference
  before insert on sale_payments
  for each row execute function private.guard_duplicate_payment_reference();

insert into sale_payments values
  (1, gen_random_uuid(), gen_random_uuid(), 'usdt', 'USD', 1, E' ab\tCd '),
  (2, gen_random_uuid(), gen_random_uuid(), 'usdt', 'USD', 1, E' \t ');

select is((select reference from sale_payments where id = 1), 'ABCD',
  'Whitespace and mixed case normalize to the canonical reference');
select is((select reference from sale_payments where id = 2), null::text,
  'A whitespace-only reference is treated as absent');

select * from finish();
rollback;
