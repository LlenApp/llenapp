-- =====================================================================
-- Phase 2: cash control.
--   * cash_registers: physical drawers (default "Caja principal").
--   * cash_shifts: opening float, blind count at close, expected vs
--     counted per payment method and the difference.
--   * cash_movements: withdrawals, deposits and expenses during a shift.
--   * Mobile payment verification by owner/admin.
--   * Sales report RPC.
-- Module: 'cash' (sales need an open shift only when it is enabled).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Registers
-- ---------------------------------------------------------------------
create table public.cash_registers (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 40),
  is_active   boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index cash_registers_tenant_idx on public.cash_registers (tenant_id, sort_order);

create trigger cash_registers_set_updated_at
  before update on public.cash_registers
  for each row execute function private.set_updated_at();
create trigger cash_registers_audit after insert or update or delete on public.cash_registers
  for each row execute function private.audit_row();

-- Every company starts with one register.
create function private.create_default_register()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.cash_registers (tenant_id, name) values (new.id, 'Caja principal');
  return new;
end;
$$;

create trigger tenants_default_register
  after insert on public.tenants
  for each row execute function private.create_default_register();

insert into public.cash_registers (tenant_id, name)
select id, 'Caja principal' from public.tenants;

-- ---------------------------------------------------------------------
-- Shifts
-- ---------------------------------------------------------------------
create table public.cash_shifts (
  id                   uuid primary key default gen_random_uuid(),
  tenant_id            uuid not null references public.tenants (id) on delete restrict,
  register_id          uuid not null references public.cash_registers (id) on delete restrict,
  status               text not null default 'open' check (status in ('open', 'closed')),
  opened_by            uuid not null references auth.users (id),
  opened_at            timestamptz not null default now(),
  opening_usd          numeric(12, 2) not null default 0 check (opening_usd >= 0),
  opening_ves          numeric(14, 2) not null default 0 check (opening_ves >= 0),
  closed_by            uuid references auth.users (id),
  closed_at            timestamptz,
  -- What the system expected at close (cash includes float, change and movements).
  expected_cash_usd    numeric(12, 2),
  expected_cash_ves    numeric(14, 2),
  expected_card_ves    numeric(14, 2),
  expected_mobile_ves  numeric(14, 2),
  expected_usdt        numeric(12, 2),
  -- What the cashier counted (blind: without seeing the expected values).
  counted_cash_usd     numeric(12, 2) check (counted_cash_usd >= 0),
  counted_cash_ves     numeric(14, 2) check (counted_cash_ves >= 0),
  counted_card_ves     numeric(14, 2) check (counted_card_ves >= 0),
  counted_mobile_ves   numeric(14, 2) check (counted_mobile_ves >= 0),
  counted_usdt         numeric(12, 2) check (counted_usdt >= 0),
  sales_count          integer,
  notes                text check (char_length(notes) <= 500),
  check ((status = 'closed') = (closed_at is not null))
);

-- Only one open shift per register.
create unique index cash_shifts_one_open_per_register
  on public.cash_shifts (register_id) where status = 'open';
create index cash_shifts_tenant_opened_idx on public.cash_shifts (tenant_id, opened_at desc);

create trigger cash_shifts_audit after insert or update on public.cash_shifts
  for each row execute function private.audit_row();
create trigger cash_shifts_no_delete before delete on public.cash_shifts
  for each row execute function private.sales_no_delete();

alter table public.sales add column shift_id uuid references public.cash_shifts (id) on delete restrict;
create index sales_shift_idx on public.sales (shift_id) where shift_id is not null;

-- ---------------------------------------------------------------------
-- Cash movements (append-only)
-- ---------------------------------------------------------------------
create table public.cash_movements (
  id          bigint generated always as identity primary key,
  tenant_id   uuid not null references public.tenants (id) on delete restrict,
  shift_id    uuid not null references public.cash_shifts (id) on delete restrict,
  kind        text not null check (kind in ('withdrawal', 'expense', 'deposit')),
  currency    text not null check (currency in ('USD', 'VES')),
  amount      numeric(14, 2) not null check (amount > 0),
  reason      text not null check (char_length(btrim(reason)) between 3 and 200),
  created_by  uuid not null references auth.users (id),
  created_at  timestamptz not null default now()
);

create index cash_movements_shift_idx on public.cash_movements (shift_id);

create trigger cash_movements_immutable
  before update or delete on public.cash_movements
  for each row execute function private.audit_log_immutable();

-- ---------------------------------------------------------------------
-- Mobile payment verification note
-- ---------------------------------------------------------------------
alter table public.sale_payments
  add column verification_note text check (char_length(verification_note) <= 200);

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.cash_registers enable row level security;
alter table public.cash_shifts    enable row level security;
alter table public.cash_movements enable row level security;

revoke all on public.cash_registers, public.cash_shifts, public.cash_movements from anon, authenticated;

-- Registers: every member reads (the POS picks one); owner/admin manage.
grant select on public.cash_registers to authenticated;
grant insert (tenant_id, name, is_active, sort_order) on public.cash_registers to authenticated;
grant update (name, is_active, sort_order) on public.cash_registers to authenticated;

create policy cash_registers_select on public.cash_registers
  for select to authenticated
  using (tenant_id in (select private.my_tenant_ids()) and (select private.module_enabled(tenant_id, 'cash')));
create policy cash_registers_insert on public.cash_registers
  for insert to authenticated
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
              and (select private.module_enabled(tenant_id, 'cash')));
create policy cash_registers_update on public.cash_registers
  for update to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])))
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])));

-- Shifts and movements: only owner/admin read them directly. Cashiers use
-- RPCs, so they never see the expected amounts (blind count).
grant select on public.cash_shifts, public.cash_movements to authenticated;

create policy cash_shifts_select on public.cash_shifts
  for select to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
         and (select private.module_enabled(tenant_id, 'cash')));
create policy cash_movements_select on public.cash_movements
  for select to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
         and (select private.module_enabled(tenant_id, 'cash')));

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

-- Open shift that a sale must belong to. NULL when the cash module is off.
create function private.require_open_shift(p_tenant_id uuid, p_register_id uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_shift uuid;
begin
  if not private.module_enabled(p_tenant_id, 'cash') then
    return null;
  end if;
  if p_register_id is null then
    raise exception 'Elige la caja donde vas a cobrar' using errcode = 'check_violation';
  end if;

  select s.id into v_shift
  from public.cash_shifts s
  join public.cash_registers r on r.id = s.register_id
  where s.register_id = p_register_id and s.tenant_id = p_tenant_id
    and s.status = 'open' and r.is_active;

  if v_shift is null then
    raise exception 'No hay un turno de caja abierto. Abre el turno antes de vender.'
      using errcode = 'check_violation';
  end if;
  return v_shift;
end;
$$;

-- Expected amounts for a shift, per method. Voided sales do not count.
create function private.shift_expected(p_shift_id uuid)
returns table (
  cash_usd numeric, cash_ves numeric, card_ves numeric, mobile_ves numeric, usdt numeric, sales_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with sh as (
    select * from public.cash_shifts where id = p_shift_id
  ), sales as (
    select s.* from public.sales s, sh where s.shift_id = sh.id and s.status = 'completed'
  ), pays as (
    select p.method, sum(p.amount) as amount
    from public.sale_payments p join sales s on s.id = p.sale_id
    group by p.method
  ), mov as (
    select currency,
           sum(case when kind = 'deposit' then amount else -amount end) as net
    from public.cash_movements where shift_id = p_shift_id
    group by currency
  )
  select
    sh.opening_usd + coalesce((select amount from pays where method = 'cash_usd'), 0)
      - coalesce((select sum(change_usd) from sales), 0)
      + coalesce((select net from mov where currency = 'USD'), 0),
    sh.opening_ves + coalesce((select amount from pays where method = 'cash_ves'), 0)
      - coalesce((select sum(change_ves) from sales), 0)
      + coalesce((select net from mov where currency = 'VES'), 0),
    coalesce((select amount from pays where method = 'card'), 0),
    coalesce((select amount from pays where method = 'mobile_payment'), 0),
    coalesce((select amount from pays where method = 'usdt'), 0),
    (select count(*)::int from sales)
  from sh;
$$;

-- ---------------------------------------------------------------------
-- RPC: shifts
-- ---------------------------------------------------------------------

-- Current open shift of a register, WITHOUT expected amounts (POS view).
create function public.pos_current_shift(p_tenant_id uuid, p_register_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id, 'opened_at', s.opened_at,
    'opened_by', coalesce(nullif(p.full_name, ''), 'Vendedor'),
    'opening_usd', s.opening_usd, 'opening_ves', s.opening_ves)
  from public.cash_shifts s
  left join public.profiles p on p.id = s.opened_by
  where s.tenant_id = p_tenant_id and s.register_id = p_register_id and s.status = 'open'
    and p_tenant_id in (select private.my_tenant_ids());
$$;

create function public.open_shift(
  p_tenant_id uuid,
  p_register_id uuid,
  p_opening_usd numeric,
  p_opening_ves numeric,
  p_pos_token text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seller uuid := private.resolve_seller(p_tenant_id, p_pos_token);
  v_shift uuid;
begin
  if not private.module_enabled(p_tenant_id, 'cash') then
    raise exception 'El módulo de caja no está activo' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.cash_registers
                 where id = p_register_id and tenant_id = p_tenant_id and is_active) then
    raise exception 'Esa caja no existe o está desactivada' using errcode = 'foreign_key_violation';
  end if;
  if p_opening_usd is null or p_opening_usd < 0 or p_opening_ves is null or p_opening_ves < 0
     or p_opening_usd > 100000 or p_opening_ves > 1000000000 then
    raise exception 'El fondo inicial no es válido' using errcode = 'check_violation';
  end if;

  begin
    insert into public.cash_shifts (tenant_id, register_id, opened_by, opening_usd, opening_ves)
    values (p_tenant_id, p_register_id, v_seller, round(p_opening_usd, 2), round(p_opening_ves, 2))
    returning id into v_shift;
  exception when unique_violation then
    raise exception 'Esta caja ya tiene un turno abierto' using errcode = 'unique_violation';
  end;

  return v_shift;
end;
$$;

-- Blind close: the cashier sends what they counted and never receives the
-- expected amounts; owner/admin see the difference in the panel.
create function public.close_shift(
  p_shift_id uuid,
  p_counted_cash_usd numeric,
  p_counted_cash_ves numeric,
  p_counted_card_ves numeric,
  p_counted_mobile_ves numeric,
  p_counted_usdt numeric,
  p_notes text default null,
  p_pos_token text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shift record;
  v_closer uuid;
  v_exp record;
begin
  select * into v_shift from public.cash_shifts where id = p_shift_id for update;
  if v_shift.id is null then
    raise exception 'El turno no existe' using errcode = 'foreign_key_violation';
  end if;

  v_closer := private.resolve_seller(v_shift.tenant_id, p_pos_token);

  if v_shift.status <> 'open' then
    raise exception 'Este turno ya está cerrado' using errcode = 'check_violation';
  end if;
  if coalesce(p_counted_cash_usd, -1) < 0 or coalesce(p_counted_cash_ves, -1) < 0
     or coalesce(p_counted_card_ves, -1) < 0 or coalesce(p_counted_mobile_ves, -1) < 0
     or coalesce(p_counted_usdt, -1) < 0 then
    raise exception 'Escribe lo contado en cada forma de pago (0 si no hubo)' using errcode = 'check_violation';
  end if;

  select * into v_exp from private.shift_expected(p_shift_id);

  update public.cash_shifts set
    status = 'closed', closed_by = v_closer, closed_at = now(),
    expected_cash_usd = round(v_exp.cash_usd, 2), expected_cash_ves = round(v_exp.cash_ves, 2),
    expected_card_ves = round(v_exp.card_ves, 2), expected_mobile_ves = round(v_exp.mobile_ves, 2),
    expected_usdt = round(v_exp.usdt, 2), sales_count = v_exp.sales_count,
    counted_cash_usd = round(p_counted_cash_usd, 2), counted_cash_ves = round(p_counted_cash_ves, 2),
    counted_card_ves = round(p_counted_card_ves, 2), counted_mobile_ves = round(p_counted_mobile_ves, 2),
    counted_usdt = round(p_counted_usdt, 2),
    notes = nullif(left(btrim(p_notes), 500), '')
  where id = p_shift_id;
end;
$$;

create function public.add_cash_movement(
  p_shift_id uuid,
  p_kind text,
  p_currency text,
  p_amount numeric,
  p_reason text,
  p_pos_token text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shift record;
  v_user uuid;
begin
  select * into v_shift from public.cash_shifts where id = p_shift_id;
  if v_shift.id is null then
    raise exception 'El turno no existe' using errcode = 'foreign_key_violation';
  end if;
  v_user := private.resolve_seller(v_shift.tenant_id, p_pos_token);

  if v_shift.status <> 'open' then
    raise exception 'El turno ya está cerrado' using errcode = 'check_violation';
  end if;
  if p_kind not in ('withdrawal', 'expense', 'deposit') or p_currency not in ('USD', 'VES') then
    raise exception 'Movimiento no válido' using errcode = 'check_violation';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000 then
    raise exception 'El monto debe ser mayor que cero' using errcode = 'check_violation';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'Escribe el motivo (por ejemplo "Pago cisterna")' using errcode = 'check_violation';
  end if;

  insert into public.cash_movements (tenant_id, shift_id, kind, currency, amount, reason, created_by)
  values (v_shift.tenant_id, p_shift_id, p_kind, p_currency, round(p_amount, 2), left(btrim(p_reason), 200), v_user);
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: mobile payment verification (owner/admin)
-- ---------------------------------------------------------------------
create function public.verify_payment(p_payment_id bigint, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay record;
begin
  select * into v_pay from public.sale_payments where id = p_payment_id for update;
  if v_pay.id is null
     or not private.has_role(v_pay.tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'Solo el dueño o un administrador puede verificar pagos'
      using errcode = 'insufficient_privilege';
  end if;
  if v_pay.verification <> 'pending' then
    raise exception 'Este pago ya fue revisado' using errcode = 'check_violation';
  end if;

  update public.sale_payments set
    verification = case when p_approve then 'verified' else 'rejected' end,
    verified_by = auth.uid(), verified_at = now(),
    verification_note = nullif(left(btrim(p_note), 200), '')
  where id = p_payment_id;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: sales report (owner/admin, module 'reports')
-- ---------------------------------------------------------------------
create function public.get_sales_report(p_tenant_id uuid, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_result jsonb;
begin
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'Solo el dueño o un administrador puede ver reportes' using errcode = 'insufficient_privilege';
  end if;
  if not private.module_enabled(p_tenant_id, 'reports') then
    raise exception 'El módulo de reportes no está activo' using errcode = 'insufficient_privilege';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'Elige un rango de fechas de máximo un año' using errcode = 'check_violation';
  end if;

  select timezone into v_tz from public.tenants where id = p_tenant_id;

  with s as (
    select sa.*, (sa.created_at at time zone v_tz)::date as day
    from public.sales sa
    where sa.tenant_id = p_tenant_id
      and (sa.created_at at time zone v_tz)::date between p_from and p_to
  ), done as (
    select * from s where status = 'completed'
  )
  select jsonb_build_object(
    'totals', jsonb_build_object(
      'sales', (select count(*) from done),
      'voided', (select count(*) from s where status = 'voided'),
      'usd', (select coalesce(sum(total_usd), 0) from done),
      'ves', (select coalesce(sum(total_ves), 0) from done),
      'liters', (select coalesce(sum(i.liters), 0) from public.sale_items i join done d on d.id = i.sale_id)),
    'by_day', coalesce((
      select jsonb_agg(jsonb_build_object('day', day, 'sales', n, 'usd', usd, 'ves', ves) order by day)
      from (select day, count(*) n, sum(total_usd) usd, sum(total_ves) ves from done group by day) x), '[]'::jsonb),
    'by_product', coalesce((
      select jsonb_agg(jsonb_build_object('name', name, 'qty', qty, 'usd', usd, 'liters', liters) order by usd desc)
      from (select i.product_name name, sum(i.qty) qty, sum(i.line_total_usd) usd, sum(i.liters) liters
            from public.sale_items i join done d on d.id = i.sale_id group by i.product_name) x), '[]'::jsonb),
    'by_seller', coalesce((
      select jsonb_agg(jsonb_build_object('name', name, 'sales', n, 'usd', usd) order by usd desc)
      from (select coalesce(nullif(p.full_name, ''), 'Vendedor') name, count(*) n, sum(d.total_usd) usd
            from done d left join public.profiles p on p.id = d.seller_id group by 1) x), '[]'::jsonb),
    'by_method', coalesce((
      select jsonb_agg(jsonb_build_object('method', method, 'currency', currency, 'amount', amount,
               'amount_usd', amount_usd, 'pending', pending) order by amount_usd desc)
      from (select p.method, p.currency, sum(p.amount) amount, sum(p.amount_usd) amount_usd,
                   count(*) filter (where p.verification = 'pending') pending
            from public.sale_payments p join done d on d.id = p.sale_id group by 1, 2) x), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

-- ---------------------------------------------------------------------
-- create_sale: same logic as Phase 1, now tied to the open cash shift.
-- ---------------------------------------------------------------------
drop function public.create_sale(uuid, uuid, jsonb, jsonb, numeric, numeric, text, text, text);

create function public.create_sale(
  p_tenant_id uuid,
  p_sale_id uuid,
  p_items jsonb,
  p_payments jsonb,
  p_change_usd numeric default 0,
  p_change_ves numeric default 0,
  p_pos_token text default null,
  p_customer_name text default null,
  p_customer_phone text default null,
  p_register_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seller uuid;
  v_rate record;
  v_number bigint;
  v_total_usd numeric(12, 2) := 0;
  v_paid_usd numeric := 0;
  v_excess numeric;
  v_change_total numeric;
  v_loss numeric;
  v_liters_total numeric := 0;
  v_warning boolean := false;
  v_line record;
  v_pay jsonb;
  v_method text;
  v_currency text;
  v_amount numeric;
  v_reference text;
  v_existing record;
  v_lines jsonb;
  v_pays jsonb := '[]'::jsonb;
  v_liters numeric;
  v_shift uuid;
begin
  v_seller := private.resolve_seller(p_tenant_id, p_pos_token);

  -- Idempotency: the same sale sent twice returns the first result.
  select id, number, total_usd, total_ves, stock_warning into v_existing
  from public.sales where id = p_sale_id and tenant_id = p_tenant_id;
  if v_existing.id is not null then
    return jsonb_build_object('sale_id', v_existing.id, 'number', v_existing.number,
      'total_usd', v_existing.total_usd, 'total_ves', v_existing.total_ves,
      'stock_warning', v_existing.stock_warning, 'signature', private.note_signature(v_existing.id),
      'duplicate', true);
  end if;

  if p_sale_id is null then
    raise exception 'Falta el identificador de la venta' using errcode = 'check_violation';
  end if;

  -- Every sale belongs to the open shift of its register (when 'cash' is on).
  v_shift := private.require_open_shift(p_tenant_id, p_register_id);

  select * into v_rate from private.current_rate(p_tenant_id);
  if v_rate.rate_ves is null then
    raise exception 'No hay tasa del día. Pide al dueño que la cargue.' using errcode = 'check_violation';
  end if;

  -- Items -------------------------------------------------------------
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta no tiene productos' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(p_items) > 50 then
    raise exception 'Demasiadas líneas en una sola venta' using errcode = 'check_violation';
  end if;

  -- Aggregate repeated products, then attach price and recipe (frozen now).
  begin
    select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into v_lines
    from (
      select q.product_id, q.qty, p.name, p.price_usd as price,
             round(p.price_usd * q.qty, 2) as line_total, p.stock_mode,
             r.liters_per_unit, r.consumed_at, coalesce(r.apply_loss, false) as apply_loss
      from (
        select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'qty')::numeric) as qty
        from jsonb_array_elements(p_items) e
        group by 1
      ) q
      left join public.products p on p.id = q.product_id and p.tenant_id = p_tenant_id and p.is_active
      left join public.product_recipes r on r.product_id = p.id
    ) x;
  exception when invalid_text_representation then
    raise exception 'Hay un producto o cantidad inválida' using errcode = 'check_violation';
  end;

  if exists (select 1 from jsonb_to_recordset(v_lines) as l(product_id uuid, qty numeric)
             where l.product_id is null or l.qty is null or l.qty <= 0 or l.qty > 1000
                or l.qty <> round(l.qty, 3)) then
    raise exception 'Las cantidades deben ser mayores que cero' using errcode = 'check_violation';
  end if;

  if exists (select 1 from jsonb_to_recordset(v_lines) as l(name text) where l.name is null) then
    raise exception 'Uno de los productos no existe o está inactivo' using errcode = 'check_violation';
  end if;

  select coalesce(sum(l.line_total), 0) into v_total_usd
  from jsonb_to_recordset(v_lines) as l(line_total numeric);

  -- Payments ----------------------------------------------------------
  if jsonb_typeof(p_payments) is distinct from 'array' or jsonb_array_length(p_payments) = 0 then
    if v_total_usd > 0 then
      raise exception 'Falta registrar el pago' using errcode = 'check_violation';
    end if;
  elsif jsonb_array_length(p_payments) > 10 then
    raise exception 'Demasiados pagos en una sola venta' using errcode = 'check_violation';
  end if;

  for v_pay in select * from jsonb_array_elements(
      case when jsonb_typeof(p_payments) = 'array' then p_payments else '[]'::jsonb end) loop
    v_method := v_pay ->> 'method';
    v_reference := nullif(btrim(v_pay ->> 'reference'), '');
    begin
      v_amount := round((v_pay ->> 'amount')::numeric, 2);
    exception when invalid_text_representation then
      raise exception 'Monto de pago inválido' using errcode = 'check_violation';
    end;

    if v_method is null or v_method not in ('card', 'mobile_payment', 'cash_ves', 'cash_usd', 'usdt') then
      raise exception 'Forma de pago no válida' using errcode = 'check_violation';
    end if;
    if v_amount is null or v_amount <= 0 then
      raise exception 'Cada pago debe ser mayor que cero' using errcode = 'check_violation';
    end if;
    if v_method = 'mobile_payment' and (v_reference is null or v_reference !~ '^[0-9]{4,20}$') then
      raise exception 'El pago móvil necesita la referencia (solo números)' using errcode = 'check_violation';
    end if;
    if v_reference is not null and v_reference !~ '^[0-9A-Za-z-]{4,30}$' then
      raise exception 'La referencia no es válida' using errcode = 'check_violation';
    end if;

    v_currency := case when v_method in ('cash_usd', 'usdt') then 'USD' else 'VES' end;
    v_pays := v_pays || jsonb_build_object(
      'method', v_method, 'currency', v_currency, 'amount', v_amount,
      'amount_usd', case when v_currency = 'USD' then v_amount else round(v_amount / v_rate.rate_ves, 4) end,
      'reference', v_reference);
  end loop;

  select coalesce(sum((e ->> 'amount_usd')::numeric), 0) into v_paid_usd
  from jsonb_array_elements(v_pays) e;

  -- Tolerance of 1 cent of a dollar for Bs rounding.
  if v_paid_usd < v_total_usd - 0.01 then
    raise exception 'Falta dinero: pagado % USD de % USD', round(v_paid_usd, 2), v_total_usd
      using errcode = 'check_violation';
  end if;

  if coalesce(p_change_usd, 0) < 0 or coalesce(p_change_ves, 0) < 0 then
    raise exception 'El vuelto no puede ser negativo' using errcode = 'check_violation';
  end if;

  v_excess := greatest(v_paid_usd - v_total_usd, 0);
  v_change_total := round(coalesce(p_change_usd, 0), 2) + round(coalesce(p_change_ves, 0), 2) / v_rate.rate_ves;
  if abs(v_change_total - v_excess) > 0.01 then
    raise exception 'El vuelto no cuadra: deben ser % USD', round(v_excess, 2) using errcode = 'check_violation';
  end if;
  if v_change_total > 0 and not exists (
    select 1 from jsonb_array_elements(v_pays) e where e ->> 'method' in ('cash_ves', 'cash_usd')
  ) then
    raise exception 'Solo hay vuelto cuando se paga en efectivo' using errcode = 'check_violation';
  end if;

  if p_customer_phone is not null and p_customer_phone !~ '^\+?[0-9]{7,15}$' then
    raise exception 'El teléfono del cliente no es válido' using errcode = 'check_violation';
  end if;

  -- Write -------------------------------------------------------------
  v_number := private.next_number(p_tenant_id, 'sale');

  insert into public.sales (id, tenant_id, number, seller_id, recorded_by, customer_name, customer_phone,
    rate_ves, rate_date, total_usd, total_ves, paid_usd, change_usd, change_ves, shift_id)
  values (p_sale_id, p_tenant_id, v_number, v_seller, auth.uid(),
    nullif(left(btrim(p_customer_name), 80), ''), p_customer_phone,
    v_rate.rate_ves, v_rate.rate_date, v_total_usd, round(v_total_usd * v_rate.rate_ves, 2),
    round(v_paid_usd, 2), round(coalesce(p_change_usd, 0), 2), round(coalesce(p_change_ves, 0), 2), v_shift);

  v_loss := private.refill_loss_pct(p_tenant_id);

  for v_line in
    select * from jsonb_to_recordset(v_lines) as l(
      product_id uuid, qty numeric, name text, price numeric, line_total numeric,
      stock_mode text, liters_per_unit numeric, consumed_at text, apply_loss boolean)
    order by l.name
  loop
    v_liters := 0;
    if v_line.liters_per_unit is not null and v_line.consumed_at = 'sale' then
      v_liters := v_line.liters_per_unit * v_line.qty
                  * (1 + case when v_line.apply_loss then v_loss / 100 else 0 end);
      v_liters_total := v_liters_total + v_liters;
    end if;

    insert into public.sale_items (sale_id, tenant_id, product_id, product_name, qty,
      unit_price_usd, line_total_usd, liters)
    values (p_sale_id, p_tenant_id, v_line.product_id, v_line.name, v_line.qty,
      v_line.price, v_line.line_total, round(v_liters, 3));

    if v_line.stock_mode = 'units' then
      v_warning := private.move_stock(p_tenant_id, v_line.product_id, -v_line.qty, 'sale',
        p_sale_id, null, null) or v_warning;
    end if;
  end loop;

  v_warning := private.take_filtered_water(p_tenant_id, v_liters_total, 'sale', p_sale_id, null) or v_warning;

  if v_warning then
    update public.sales set stock_warning = true where id = p_sale_id;
  end if;

  insert into public.sale_payments (sale_id, tenant_id, method, currency, amount, amount_usd, reference, verification)
  select p_sale_id, p_tenant_id, e.val ->> 'method', e.val ->> 'currency',
         (e.val ->> 'amount')::numeric, (e.val ->> 'amount_usd')::numeric, e.val ->> 'reference',
         case when e.val ->> 'method' = 'mobile_payment' then 'pending' else 'not_required' end
  from jsonb_array_elements(v_pays) with ordinality as e(val, n)
  order by e.n;

  return jsonb_build_object(
    'sale_id', p_sale_id, 'number', v_number,
    'total_usd', v_total_usd, 'total_ves', round(v_total_usd * v_rate.rate_ves, 2),
    'stock_warning', v_warning, 'signature', private.note_signature(p_sale_id),
    'duplicate', false);
end;
$$;

-- ---------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------
revoke all on function
  private.create_default_register(),
  private.require_open_shift(uuid, uuid),
  private.shift_expected(uuid)
from public, anon, authenticated;

revoke all on function
  public.pos_current_shift(uuid, uuid),
  public.open_shift(uuid, uuid, numeric, numeric, text),
  public.close_shift(uuid, numeric, numeric, numeric, numeric, numeric, text, text),
  public.add_cash_movement(uuid, text, text, numeric, text, text),
  public.verify_payment(bigint, boolean, text),
  public.get_sales_report(uuid, date, date),
  public.create_sale(uuid, uuid, jsonb, jsonb, numeric, numeric, text, text, text, uuid)
from public, anon;

grant execute on function
  public.pos_current_shift(uuid, uuid),
  public.open_shift(uuid, uuid, numeric, numeric, text),
  public.close_shift(uuid, numeric, numeric, numeric, numeric, numeric, text, text),
  public.add_cash_movement(uuid, text, text, numeric, text, text),
  public.verify_payment(bigint, boolean, text),
  public.get_sales_report(uuid, date, date),
  public.create_sale(uuid, uuid, jsonb, jsonb, numeric, numeric, text, text, text, uuid)
to authenticated;

-- ---------------------------------------------------------------------
-- Audit noise: every sale moves tanks.level_l and products.stock_qty.
-- Those changes are already logged in water_movements / stock_movements,
-- so the audit log skips updates that only touch them (saves space on the
-- 500 MB free plan and keeps the audit screen readable).
-- ---------------------------------------------------------------------
create or replace function private.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) - 'pin_hash' end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) - 'pin_hash' end;
  v_row jsonb := coalesce(v_new, v_old);
  v_tenant uuid;
  v_record text;
begin
  if tg_op = 'UPDATE'
     and (v_old - array['updated_at', 'level_l', 'stock_qty']) = (v_new - array['updated_at', 'level_l', 'stock_qty']) then
    return null;
  end if;

  v_tenant := case
    when tg_table_name = 'tenants' then (v_row ->> 'id')::uuid
    else (v_row ->> 'tenant_id')::uuid
  end;

  v_record := coalesce(
    v_row ->> 'id',
    v_row ->> 'product_id',
    concat_ws(':', v_row ->> 'tenant_id', coalesce(v_row ->> 'user_id', v_row ->> 'module_code'))
  );

  insert into public.audit_log (tenant_id, table_name, record_id, action, old_data, new_data, actor_id)
  values (v_tenant, tg_table_name, v_record, tg_op, v_old, v_new, auth.uid());

  return null;
end;
$$;
