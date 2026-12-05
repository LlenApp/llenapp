-- Prevent reuse of payment references across POS sales and web-order reports.
-- The advisory transaction lock serializes concurrent inserts for the same
-- tenant/reference pair across both tables.
--
-- Exception: delivering an already-paid web order creates a sale payment row
-- for the very same accepted report. That is a second representation of the
-- same payment, not a second payment. Permit it only when order, tenant,
-- method, normalized reference and amount all match an accepted report.

create or replace function private.guard_duplicate_payment_reference()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reference text;
  v_duplicate boolean;
begin
  if new.reference is null or btrim(new.reference) = '' then
    return new;
  end if;

  v_reference := upper(regexp_replace(btrim(new.reference), '\s', '', 'g'));
  new.reference := v_reference;

  perform pg_advisory_xact_lock(
    hashtextextended(new.tenant_id::text || ':' || v_reference, 0)
  );

  select exists (
    select 1
    from public.sale_payments p
    where p.tenant_id = new.tenant_id
      and upper(regexp_replace(btrim(p.reference), '\s', '', 'g')) = v_reference
      and not (tg_table_name = 'sale_payments' and p.id = new.id)
    union all
    select 1
    from public.order_payment_reports r
    where r.tenant_id = new.tenant_id
      and upper(regexp_replace(btrim(r.reference), '\s', '', 'g')) = v_reference
      and not (
        tg_table_name = 'order_payment_reports'
        and r.id = new.id
      )
      -- Same accepted web-order payment being carried into its delivery sale.
      and not (
        tg_table_name = 'sale_payments'
        and r.order_id = new.sale_id
        and r.status = 'accepted'
        and r.method = new.method
        and r.amount = new.amount
      )
  ) into v_duplicate;

  if v_duplicate then
    raise exception 'Esta referencia de pago ya fue registrada en esta empresa'
      using errcode = 'unique_violation';
  end if;

  return new;
end;
$$;

create trigger sale_payments_unique_reference
  before insert or update of tenant_id, reference on public.sale_payments
  for each row execute function private.guard_duplicate_payment_reference();

create trigger order_payment_reports_unique_reference
  before insert or update of tenant_id, reference on public.order_payment_reports
  for each row execute function private.guard_duplicate_payment_reference();
