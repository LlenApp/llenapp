-- Prevent reuse of payment references across POS sales and web-order reports.
-- A prepaid order delivery is the one intentional exception: its accepted
-- report and generated sale-payment row represent the same underlying payment.

create or replace function private.guard_duplicate_payment_reference()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reference text;
  v_duplicate boolean := false;
begin
  v_reference := nullif(upper(regexp_replace(new.reference, '\s', '', 'g')), '');
  -- Preserve the original representation used by existing receipt consumers.
  if v_reference is null then
    new.reference := null;
    return new;
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(new.tenant_id::text || ':' || v_reference, 0)
  );

  if tg_table_name = 'sale_payments' then
    -- A sale payment may mirror the accepted payment report for this exact
    -- order, but may not reuse any other order report's reference.
    select exists (
      select 1
      from public.order_payment_reports r
      where r.tenant_id = new.tenant_id
        and upper(regexp_replace(btrim(r.reference), '\s', '', 'g')) = v_reference
        and not (
          r.order_id = new.sale_id
          and r.status = 'accepted'
          and r.method = new.method
          and r.currency = new.currency
          and r.amount = new.amount
        )
    ) into v_duplicate;

    if exists (
      select 1
      from public.sale_payments p
      where p.tenant_id = new.tenant_id
        and upper(regexp_replace(btrim(p.reference), '\s', '', 'g')) = v_reference
        and p.id is distinct from new.id
    ) then
      v_duplicate := true;
    end if;
  elsif tg_table_name = 'order_payment_reports' then
    select exists (
      select 1
      from public.sale_payments p
      where p.tenant_id = new.tenant_id
        and upper(regexp_replace(btrim(p.reference), '\s', '', 'g')) = v_reference
    ) into v_duplicate;

    if exists (
      select 1
      from public.order_payment_reports r
      where r.tenant_id = new.tenant_id
        and upper(regexp_replace(btrim(r.reference), '\s', '', 'g')) = v_reference
        and r.id is distinct from new.id
    ) then
      v_duplicate := true;
    end if;
  else
    raise exception 'Tabla no admitida para validar referencias de pago'
      using errcode = 'check_violation';
  end if;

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
