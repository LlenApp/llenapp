-- =====================================================================
-- Order payments reported by customers (with proof image), payment data
-- shown in the portal, and customer database RPCs.
--
--   * order_payment_reports: "Ya pagué" from the portal or tracking page.
--     The proof image lives in the private storage bucket "payment-proofs"
--     under <tenant_id>/<order_id>/<file>. Only the report-payment Edge
--     Function (service role) writes them; owner/admin review them.
--   * settings.payments: data the customer needs to pay (bank, phone, ID,
--     Binance). Public by design: it is shown in the portal.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Storage bucket for proofs (private, images/PDF up to 5 MB)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do nothing;

-- Owner/admin of the company in the first folder can view the files.
create policy payment_proofs_select on storage.objects for select to authenticated
  using (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[1] in (
      select m.tenant_id::text from public.tenant_members m
      where m.user_id = (select auth.uid()) and m.is_active and m.role in ('owner', 'admin')
    )
  );

-- ---------------------------------------------------------------------
-- Payment reports
-- ---------------------------------------------------------------------
create table public.order_payment_reports (
  id           bigint generated always as identity primary key,
  tenant_id    uuid not null references public.tenants (id) on delete cascade,
  order_id     uuid not null references public.orders (id) on delete restrict,
  method       text not null check (method in ('mobile_payment', 'usdt', 'card', 'cash_usd', 'cash_ves')),
  amount       numeric(14, 2) not null check (amount > 0 and amount < 1000000000),
  currency     text not null check (currency in ('USD', 'VES')),
  reference    text check (reference ~ '^[0-9A-Za-z-]{4,40}$'),
  proof_path   text check (char_length(proof_path) <= 300),
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  review_note  text check (char_length(review_note) <= 200),
  reviewed_by  uuid references auth.users (id),
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now(),
  check (reference is not null or proof_path is not null),
  check ((method in ('cash_usd', 'usdt')) = (currency = 'USD'))
);

create index order_payment_reports_order_idx on public.order_payment_reports (order_id, created_at desc);
create index order_payment_reports_pending_idx on public.order_payment_reports (tenant_id) where status = 'pending';

create trigger order_payment_reports_audit after insert or update on public.order_payment_reports
  for each row execute function private.audit_row();
create trigger order_payment_reports_no_delete before delete on public.order_payment_reports
  for each row execute function private.sales_no_delete();

alter table public.order_payment_reports enable row level security;
revoke all on public.order_payment_reports from anon, authenticated;
grant select on public.order_payment_reports to authenticated;

-- Visible to whoever can see the order (owner/admin, and the assigned driver).
create policy order_payment_reports_select on public.order_payment_reports for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));

-- Paid status of an order, derived from its reports.
create function private.order_payment_status(p_order_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.order_payment_reports where order_id = p_order_id and status = 'accepted') then 'paid'
    when exists (select 1 from public.order_payment_reports where order_id = p_order_id and status = 'pending') then 'reported'
    else 'unpaid'
  end;
$$;

-- Called ONLY by the report-payment Edge Function (service role) after it
-- has verified the signed link and stored the file.
create function public.submit_payment_report(
  p_order_id uuid,
  p_signature text,
  p_method text,
  p_amount numeric,
  p_reference text,
  p_proof_path text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_id bigint;
begin
  select * into v_order from public.orders where id = p_order_id;
  if v_order.id is null or private.order_signature(p_order_id) is distinct from p_signature then
    raise exception 'Enlace de pedido no válido' using errcode = 'insufficient_privilege';
  end if;
  if v_order.status in ('delivered', 'cancelled') then
    raise exception 'Este pedido ya está cerrado' using errcode = 'check_violation';
  end if;
  if (select count(*) from public.order_payment_reports where order_id = p_order_id) >= 5 then
    raise exception 'Ya reportaste varios pagos para este pedido. Escríbenos por WhatsApp.' using errcode = 'check_violation';
  end if;
  if p_method not in ('mobile_payment', 'usdt') then
    raise exception 'Solo se reportan pagos móviles o USDT' using errcode = 'check_violation';
  end if;
  if p_proof_path is not null and p_proof_path !~ ('^' || v_order.tenant_id::text || '/' || p_order_id::text || '/') then
    raise exception 'Archivo no válido' using errcode = 'check_violation';
  end if;

  insert into public.order_payment_reports (tenant_id, order_id, method, amount, currency, reference, proof_path)
  values (v_order.tenant_id, p_order_id, p_method, round(p_amount, 2),
          case when p_method = 'usdt' then 'USD' else 'VES' end,
          nullif(regexp_replace(coalesce(p_reference, ''), '\s', '', 'g'), ''), p_proof_path)
  returning id into v_id;
  return v_id;
end;
$$;

create function public.review_payment_report(p_report_id bigint, p_accept boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report record;
begin
  select * into v_report from public.order_payment_reports where id = p_report_id for update;
  if v_report.id is null
     or not private.has_role(v_report.tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'Solo el dueño o un administrador puede revisar pagos' using errcode = 'insufficient_privilege';
  end if;
  if v_report.status <> 'pending' then
    raise exception 'Este pago ya fue revisado' using errcode = 'check_violation';
  end if;
  update public.order_payment_reports set
    status = case when p_accept then 'accepted' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now(),
    review_note = nullif(left(btrim(p_note), 200), '')
  where id = p_report_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Portal: payment data + paid status
-- ---------------------------------------------------------------------
create or replace function public.get_web_catalog(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', t.name, 'phone', t.phone, 'today', private.tenant_today(t.id),
    'rate_ves', (select r.rate_ves from private.current_rate(t.id) r),
    'payments', coalesce(t.settings -> 'payments', '{}'::jsonb),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price_usd', p.price_usd)
                       order by p.sort_order, p.name)
      from public.products p where p.tenant_id = t.id and p.is_active and p.web_enabled), '[]'::jsonb),
    'zones', coalesce((
      select jsonb_agg(jsonb_build_object('id', z.id, 'name', z.name) order by z.sort_order, z.name)
      from public.delivery_zones z where z.tenant_id = t.id and z.is_active), '[]'::jsonb),
    'slots', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.sort_order, s.name)
      from public.delivery_slots s where s.tenant_id = t.id and s.is_active), '[]'::jsonb))
  from public.tenants t
  where t.slug = lower(btrim(p_slug)) and t.is_active
    and private.module_enabled(t.id, 'web_orders');
$$;

create or replace function private.order_json(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id, 'number', o.number, 'status', o.status,
    'delivery_date', o.delivery_date, 'slot', s.name, 'zone', z.name,
    'contact_name', o.contact_name, 'total_usd', o.total_usd,
    'rate_ves', (select r.rate_ves from private.current_rate(t.id) r),
    'payment_status', private.order_payment_status(o.id),
    'company', jsonb_build_object('name', t.name, 'phone', t.phone,
                                  'payments', coalesce(t.settings -> 'payments', '{}'::jsonb)),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('name', i.product_name, 'qty', i.qty,
                'unit_price_usd', i.unit_price_usd) order by i.id), '[]'::jsonb)
              from public.order_items i where i.order_id = o.id),
    'created_at', o.created_at, 'dispatched_at', o.dispatched_at, 'delivered_at', o.delivered_at)
  from public.orders o
  join public.tenants t on t.id = o.tenant_id
  left join public.delivery_slots s on s.id = o.slot_id
  left join public.delivery_zones z on z.id = o.zone_id
  where o.id = p_order_id;
$$;

-- settings.payments must be an object of short strings.
alter table public.tenants drop constraint tenants_settings_valid;
alter table public.tenants add constraint tenants_settings_valid check (
  (settings #> '{inventory,on_insufficient}' is null
    or settings #>> '{inventory,on_insufficient}' in ('warn', 'block'))
  and (settings #> '{water,refill_loss_pct}' is null
    or (jsonb_typeof(settings #> '{water,refill_loss_pct}') = 'number'
        and (settings #>> '{water,refill_loss_pct}')::numeric between 0 and 20))
  and (settings #> '{web,max_orders_per_hour}' is null
    or (jsonb_typeof(settings #> '{web,max_orders_per_hour}') = 'number'
        and (settings #>> '{web,max_orders_per_hour}')::numeric between 1 and 20))
  and (settings #> '{customers,reminder_days}' is null
    or (jsonb_typeof(settings #> '{customers,reminder_days}') = 'number'
        and (settings #>> '{customers,reminder_days}')::numeric between 1 and 90))
  and (settings #> '{quality}' is null or jsonb_typeof(settings #> '{quality}') = 'object')
  and (settings #> '{payments}' is null or (
        jsonb_typeof(settings #> '{payments}') = 'object'
        and char_length((settings #> '{payments}')::text) <= 600))
);

-- ---------------------------------------------------------------------
-- Customer database
-- ---------------------------------------------------------------------
create function public.list_customers(p_tenant_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(p_tenant_id, 'customers') then
    raise exception 'No tienes permiso para ver clientes' using errcode = 'insufficient_privilege';
  end if;

  return coalesce((
    select jsonb_agg(row_to_json(x)::jsonb order by x.last_activity desc nulls last, x.name)
    from (
      select c.id, c.name, c.phone, c.address, c.zone_id, c.notes, c.bottles_held, c.reminder_days,
             c.reminded_at, c.created_at,
             (select count(*) from public.orders o where o.customer_id = c.id and o.status <> 'cancelled') as orders_count,
             (select count(*) from public.orders o where o.customer_id = c.id and o.status in ('new', 'confirmed', 'dispatched')) as open_orders,
             (select coalesce(sum(s.total_usd), 0) from public.sales s
               where s.tenant_id = c.tenant_id and s.customer_phone = c.phone and s.status = 'completed') as total_usd,
             greatest(c.last_order_at,
                      (select max(o.created_at) from public.orders o where o.customer_id = c.id and o.status <> 'cancelled'),
                      (select max(s.created_at) from public.sales s
                        where s.tenant_id = c.tenant_id and s.customer_phone = c.phone and s.status = 'completed')) as last_activity
      from public.customers c
      where c.tenant_id = p_tenant_id
    ) x
  ), '[]'::jsonb);
end;
$$;

create function public.get_customer_detail(p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_c record;
begin
  select * into v_c from public.customers where id = p_customer_id;
  if v_c.id is null or not private.has_role(v_c.tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'No tienes permiso para ver este cliente' using errcode = 'insufficient_privilege';
  end if;

  return jsonb_build_object(
    'customer', to_jsonb(v_c),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status,
               'total_usd', o.total_usd, 'delivery_date', o.delivery_date, 'created_at', o.created_at,
               'payment_status', private.order_payment_status(o.id)) order by o.created_at desc)
      from public.orders o where o.customer_id = v_c.id), '[]'::jsonb),
    'sales', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'number', s.number, 'status', s.status,
               'total_usd', s.total_usd, 'created_at', s.created_at) order by s.created_at desc)
      from (select * from public.sales s
            where s.tenant_id = v_c.tenant_id and s.customer_phone = v_c.phone
            order by s.created_at desc limit 50) s), '[]'::jsonb)
  );
end;
$$;

-- Staff can add customers by hand (phone normalized like the portal does).
create function public.create_customer(
  p_tenant_id uuid, p_phone text, p_name text, p_address text default null, p_zone_id uuid default null, p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := private.normalize_phone(p_phone);
  v_id uuid;
begin
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[])
     or not private.module_enabled(p_tenant_id, 'customers') then
    raise exception 'No tienes permiso para agregar clientes' using errcode = 'insufficient_privilege';
  end if;
  if v_phone is null then
    raise exception 'Escribe un celular válido, por ejemplo 0412 123 4567' using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.customers where tenant_id = p_tenant_id and phone = v_phone) then
    raise exception 'Ya existe un cliente con ese celular' using errcode = 'unique_violation';
  end if;
  insert into public.customers (tenant_id, phone, name, address, zone_id, notes)
  values (p_tenant_id, v_phone, btrim(p_name), nullif(btrim(p_address), ''), p_zone_id, nullif(btrim(p_notes), ''))
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- deliver_order: same as Phase 3, plus prepaid verification.
-- ---------------------------------------------------------------------
create or replace function public.deliver_order(
  p_order_id uuid,
  p_payments jsonb,
  p_change_usd numeric,
  p_change_ves numeric,
  p_register_id uuid,
  p_bottles_delivered integer,
  p_bottles_collected integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_items jsonb;
  v_sale jsonb;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'El pedido no existe' using errcode = 'foreign_key_violation';
  end if;
  if not (private.has_role(v_order.tenant_id, array['owner', 'admin']::public.app_role[])
          or (v_order.driver_id = auth.uid() and private.is_dispatcher(v_order.tenant_id, auth.uid()))) then
    raise exception 'Este pedido no está asignado a ti' using errcode = 'insufficient_privilege';
  end if;
  if v_order.status = 'delivered' then
    return public.create_sale(v_order.tenant_id, v_order.id, '[]'::jsonb, '[]'::jsonb);  -- idempotent retry
  end if;
  if v_order.status = 'cancelled' then
    raise exception 'Este pedido fue cancelado' using errcode = 'check_violation';
  end if;
  if coalesce(p_bottles_delivered, -1) < 0 or coalesce(p_bottles_collected, -1) < 0
     or p_bottles_delivered > 100 or p_bottles_collected > 100 then
    raise exception 'Escribe los botellones entregados y recogidos (0 si no hubo)' using errcode = 'check_violation';
  end if;

  select jsonb_agg(jsonb_build_object('product_id', product_id, 'qty', qty) order by id) into v_items
  from public.order_items where order_id = p_order_id;

  -- The sale id is the order id: a retried delivery never creates two sales.
  v_sale := public.create_sale(v_order.tenant_id, v_order.id, v_items, p_payments,
    coalesce(p_change_usd, 0), coalesce(p_change_ves, 0), null, v_order.contact_name, v_order.phone, p_register_id);

  -- Paid in advance: payments that match an accepted report are verified.
  update public.sale_payments sp set
    verification = 'verified', verified_by = r.reviewed_by, verified_at = r.reviewed_at
  from public.order_payment_reports r
  where sp.sale_id = v_order.id and r.order_id = v_order.id and r.status = 'accepted'
    and sp.method = r.method and sp.reference is not distinct from r.reference
    and sp.verification = 'pending';

  update public.orders set
    status = 'delivered', delivered_at = now(), sale_id = v_order.id,
    driver_id = coalesce(driver_id, auth.uid()),
    dispatched_at = coalesce(dispatched_at, now()), confirmed_at = coalesce(confirmed_at, now()),
    bottles_delivered = p_bottles_delivered, bottles_collected = p_bottles_collected
  where id = p_order_id;

  update public.customers set
    bottles_held = greatest(bottles_held + p_bottles_delivered - p_bottles_collected, 0),
    orders_count = orders_count + 1,
    last_order_at = now()
  where id = v_order.customer_id;

  return v_sale;
end;
$$;

-- ---------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------
revoke all on function private.order_payment_status(uuid) from public, anon;
grant execute on function private.order_payment_status(uuid) to authenticated;

revoke all on function
  public.submit_payment_report(uuid, text, text, numeric, text, text),
  public.review_payment_report(bigint, boolean, text),
  public.list_customers(uuid),
  public.get_customer_detail(uuid),
  public.create_customer(uuid, text, text, text, uuid, text)
from public, anon, authenticated;

grant execute on function public.submit_payment_report(uuid, text, text, numeric, text, text) to service_role;
grant execute on function
  public.review_payment_report(bigint, boolean, text),
  public.list_customers(uuid),
  public.get_customer_detail(uuid),
  public.create_customer(uuid, text, text, text, uuid, text)
to authenticated;
