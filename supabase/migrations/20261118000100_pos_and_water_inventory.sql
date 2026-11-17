-- =====================================================================
-- Phase 1: products, exchange rate, water tanks, recipes, ice production,
-- POS sales with PIN, voids and signed delivery notes.
--
-- Module split (RLS checks the module is enabled, not only the UI):
--   pos              -> products, exchange rates, sales
--   water_inventory  -> tanks, recipes, water movements, production
-- The core (products/sales) knows nothing about water; water is attached
-- through product_recipes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tenant settings validation
--   settings.inventory.on_insufficient : 'warn' (default) | 'block'
--   settings.water.refill_loss_pct      : 0..20 (default 0)
-- ---------------------------------------------------------------------
alter table public.tenants add constraint tenants_settings_valid check (
  (settings #> '{inventory,on_insufficient}' is null
    or settings #>> '{inventory,on_insufficient}' in ('warn', 'block'))
  and (settings #> '{water,refill_loss_pct}' is null
    or (jsonb_typeof(settings #> '{water,refill_loss_pct}') = 'number'
        and (settings #>> '{water,refill_loss_pct}')::numeric between 0 and 20))
);

create function private.block_on_insufficient(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(settings #>> '{inventory,on_insufficient}', 'warn') = 'block'
  from public.tenants where id = p_tenant_id;
$$;

create function private.refill_loss_pct(p_tenant_id uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((settings #>> '{water,refill_loss_pct}')::numeric, 0)
  from public.tenants where id = p_tenant_id;
$$;

create function private.tenant_today(p_tenant_id uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone t.timezone)::date from public.tenants t where t.id = p_tenant_id;
$$;

-- Per-tenant sequential numbers (delivery notes). Row lock = no gaps from races.
create table private.tenant_counters (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  key       text not null,
  value     bigint not null default 0,
  primary key (tenant_id, key)
);

create function private.next_number(p_tenant_id uuid, p_key text)
returns bigint
language sql
security definer
set search_path = ''
as $$
  insert into private.tenant_counters as c (tenant_id, key, value)
  values (p_tenant_id, p_key, 1)
  on conflict (tenant_id, key) do update set value = c.value + 1
  returning value;
$$;

-- Secret key per tenant to sign delivery-note links (never leaves the DB).
create table private.tenant_secrets (
  tenant_id uuid primary key references public.tenants (id) on delete cascade,
  note_key  bytea not null default extensions.gen_random_bytes(32)
);

-- Who may operate the POS / water screens in a tenant.
create function private.member_role(p_tenant_id uuid, p_user_id uuid)
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.tenant_members m
  join public.tenants t on t.id = m.tenant_id
  where m.tenant_id = p_tenant_id and m.user_id = p_user_id and m.is_active and t.is_active;
$$;

-- ---------------------------------------------------------------------
-- Exchange rates (Bs per USD)
-- ---------------------------------------------------------------------
create table public.exchange_rates (
  id         bigint generated always as identity primary key,
  tenant_id  uuid not null references public.tenants (id) on delete cascade,
  rate_date  date not null,
  rate_ves   numeric(18, 4) not null check (rate_ves > 0 and rate_ves < 1000000000),
  source     text not null check (source in ('bcv', 'manual')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (tenant_id, rate_date, source)
);

-- Rate in force today: latest date not in the future; a manual rate beats
-- the BCV rate for the same date.
create function private.current_rate(p_tenant_id uuid)
returns table (rate_ves numeric, rate_date date, source text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.rate_ves, r.rate_date, r.source
  from public.exchange_rates r
  where r.tenant_id = p_tenant_id
    and r.rate_date <= private.tenant_today(p_tenant_id)
  order by r.rate_date desc, (r.source = 'manual') desc
  limit 1;
$$;

-- ---------------------------------------------------------------------
-- Products (industry-agnostic)
-- ---------------------------------------------------------------------
create table public.products (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 60),
  price_usd   numeric(12, 2) not null check (price_usd >= 0 and price_usd < 100000),
  shortcut    smallint check (shortcut between 1 and 9),        -- F1..F9 in the POS
  stock_mode  text not null default 'none' check (stock_mode in ('none', 'units')),
  stock_qty   numeric(12, 3) not null default 0,                 -- only changed by RPCs
  unit_label  text not null default 'und' check (char_length(unit_label) between 1 and 10),
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (tenant_id, id)
);

create unique index products_shortcut_unique
  on public.products (tenant_id, shortcut) where shortcut is not null and is_active;
create index products_tenant_idx on public.products (tenant_id, sort_order);

create trigger products_set_updated_at
  before update on public.products
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------
-- Water: tanks, recipes (BOM in liters), movements
-- ---------------------------------------------------------------------
create table public.tanks (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  capacity_l  numeric(10, 1) not null check (capacity_l > 0 and capacity_l <= 1000000),
  water_type  text not null check (water_type in ('raw', 'filtered')),
  level_l     numeric(12, 3) not null default 0,   -- may go negative only in "warn" mode
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index tanks_tenant_idx on public.tanks (tenant_id, water_type);

create trigger tanks_set_updated_at
  before update on public.tanks
  for each row execute function private.set_updated_at();

create table public.product_recipes (
  product_id      uuid primary key,
  tenant_id       uuid not null,
  liters_per_unit numeric(10, 3) not null check (liters_per_unit > 0 and liters_per_unit <= 10000),
  -- 'sale': water leaves the tanks when sold (refills).
  -- 'production': water leaves when a batch is produced (ice); sales use stock.
  consumed_at     text not null default 'sale' check (consumed_at in ('sale', 'production')),
  apply_loss      boolean not null default false,  -- apply refill_loss_pct
  updated_at      timestamptz not null default now(),
  foreign key (tenant_id, product_id) references public.products (tenant_id, id) on delete cascade
);

create trigger product_recipes_set_updated_at
  before update on public.product_recipes
  for each row execute function private.set_updated_at();

create function private.check_recipe()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.consumed_at = 'production' and not exists (
    select 1 from public.products where id = new.product_id and stock_mode = 'units'
  ) then
    raise exception 'Un producto que se produce por lotes debe llevar stock por unidad'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger product_recipes_check
  before insert or update on public.product_recipes
  for each row execute function private.check_recipe();

-- ---------------------------------------------------------------------
-- Sales
-- ---------------------------------------------------------------------
create table public.sales (
  id             uuid primary key,                       -- generated by the client: retry-safe
  tenant_id      uuid not null references public.tenants (id) on delete restrict,
  number         bigint not null,
  status         text not null default 'completed' check (status in ('completed', 'voided')),
  channel        text not null default 'pos' check (channel in ('pos')),
  seller_id      uuid not null references auth.users (id),
  recorded_by    uuid not null references auth.users (id),  -- account that sent it (station or seller)
  customer_name  text check (char_length(customer_name) <= 80),
  customer_phone text check (customer_phone ~ '^\+?[0-9]{7,15}$'),
  rate_ves       numeric(18, 4) not null check (rate_ves > 0),
  rate_date      date not null,
  total_usd      numeric(12, 2) not null check (total_usd >= 0),
  total_ves      numeric(14, 2) not null check (total_ves >= 0),
  paid_usd       numeric(12, 2) not null check (paid_usd >= 0),
  change_usd     numeric(12, 2) not null default 0 check (change_usd >= 0),
  change_ves     numeric(14, 2) not null default 0 check (change_ves >= 0),
  stock_warning  boolean not null default false,          -- sold with insufficient water/stock
  created_at     timestamptz not null default now(),
  voided_at      timestamptz,
  voided_by      uuid references auth.users (id),
  void_reason    text,
  unique (tenant_id, number),
  check ((status = 'voided') = (voided_at is not null and voided_by is not null and void_reason is not null))
);

create index sales_tenant_created_idx on public.sales (tenant_id, created_at desc);
create index sales_seller_idx on public.sales (seller_id, created_at desc);

create table public.sale_items (
  id             bigint generated always as identity primary key,
  sale_id        uuid not null references public.sales (id) on delete restrict,
  tenant_id      uuid not null references public.tenants (id) on delete restrict,
  product_id     uuid not null references public.products (id) on delete restrict,
  product_name   text not null,
  qty            numeric(10, 3) not null check (qty > 0),
  unit_price_usd numeric(12, 2) not null check (unit_price_usd >= 0),
  line_total_usd numeric(12, 2) not null check (line_total_usd >= 0),
  liters         numeric(12, 3) not null default 0
);

create index sale_items_sale_idx on public.sale_items (sale_id);

create table public.sale_payments (
  id           bigint generated always as identity primary key,
  sale_id      uuid not null references public.sales (id) on delete restrict,
  tenant_id    uuid not null references public.tenants (id) on delete restrict,
  method       text not null check (method in ('card', 'mobile_payment', 'cash_ves', 'cash_usd', 'usdt')),
  currency     text not null check (currency in ('USD', 'VES')),
  amount       numeric(14, 2) not null check (amount > 0),
  amount_usd   numeric(12, 4) not null check (amount_usd > 0),
  reference    text check (reference ~ '^[0-9A-Za-z-]{4,30}$'),
  verification text not null default 'not_required'
    check (verification in ('not_required', 'pending', 'verified', 'rejected')),
  verified_by  uuid references auth.users (id),
  verified_at  timestamptz,
  check (method <> 'mobile_payment' or reference is not null),
  check ((method in ('cash_usd', 'usdt')) = (currency = 'USD'))
);

create index sale_payments_sale_idx on public.sale_payments (sale_id);
create index sale_payments_pending_idx on public.sale_payments (tenant_id) where verification = 'pending';

-- Inventory movement logs (append-only; written by RPCs only)
create table public.production_batches (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants (id) on delete restrict,
  product_id  uuid not null references public.products (id) on delete restrict,
  qty         numeric(12, 3) not null check (qty > 0),
  liters_used numeric(12, 3) not null check (liters_used >= 0),
  note        text check (char_length(note) <= 200),
  created_by  uuid not null references auth.users (id),
  created_at  timestamptz not null default now()
);

create table public.water_movements (
  id          bigint generated always as identity primary key,
  tenant_id   uuid not null references public.tenants (id) on delete restrict,
  tank_id     uuid not null references public.tanks (id) on delete restrict,
  kind        text not null check (kind in (
                'cistern_fill', 'filtration_out', 'filtration_in', 'sale',
                'sale_void', 'production', 'adjustment')),
  liters      numeric(12, 3) not null check (liters <> 0),
  level_after numeric(12, 3) not null,
  sale_id     uuid references public.sales (id) on delete restrict,
  batch_id    uuid references public.production_batches (id) on delete restrict,
  note        text check (char_length(note) <= 200),
  created_by  uuid references auth.users (id),
  created_at  timestamptz not null default now()
);

create index water_movements_tank_idx on public.water_movements (tank_id, created_at desc);
create index water_movements_sale_idx on public.water_movements (sale_id) where sale_id is not null;

create table public.stock_movements (
  id          bigint generated always as identity primary key,
  tenant_id   uuid not null references public.tenants (id) on delete restrict,
  product_id  uuid not null references public.products (id) on delete restrict,
  kind        text not null check (kind in ('sale', 'sale_void', 'production', 'adjustment')),
  qty         numeric(12, 3) not null check (qty <> 0),
  qty_after   numeric(12, 3) not null,
  sale_id     uuid references public.sales (id) on delete restrict,
  batch_id    uuid references public.production_batches (id) on delete restrict,
  note        text check (char_length(note) <= 200),
  created_by  uuid references auth.users (id),
  created_at  timestamptz not null default now()
);

create index stock_movements_product_idx on public.stock_movements (product_id, created_at desc);
create index stock_movements_sale_idx on public.stock_movements (sale_id) where sale_id is not null;

-- Logs are append-only.
create trigger water_movements_immutable
  before update or delete on public.water_movements
  for each row execute function private.audit_log_immutable();
create trigger stock_movements_immutable
  before update or delete on public.stock_movements
  for each row execute function private.audit_log_immutable();
create trigger production_batches_immutable
  before update or delete on public.production_batches
  for each row execute function private.audit_log_immutable();
create trigger sale_items_immutable
  before update or delete on public.sale_items
  for each row execute function private.audit_log_immutable();

-- Sales are never deleted.
create function private.sales_no_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Las ventas no se borran: se anulan' using errcode = 'insufficient_privilege';
end;
$$;

create trigger sales_no_delete before delete on public.sales
  for each row execute function private.sales_no_delete();
create trigger sale_payments_no_delete before delete on public.sale_payments
  for each row execute function private.sales_no_delete();

-- ---------------------------------------------------------------------
-- POS PIN sessions
-- ---------------------------------------------------------------------
create table private.pos_sessions (
  token_hash     bytea primary key,
  tenant_id      uuid not null references public.tenants (id) on delete cascade,
  seller_id      uuid not null references auth.users (id) on delete cascade,
  device_user_id uuid not null references auth.users (id) on delete cascade,
  expires_at     timestamptz not null,
  revoked_at     timestamptz,
  created_at     timestamptz not null default now()
);

create table private.pin_attempts (
  id             bigint generated always as identity primary key,
  tenant_id      uuid not null references public.tenants (id) on delete cascade,
  device_user_id uuid not null,
  success        boolean not null,
  created_at     timestamptz not null default now()
);

create index pin_attempts_recent_idx on private.pin_attempts (tenant_id, device_user_id, created_at desc);

-- Resolves who is acting: a PIN session (shared device) or the signed-in user.
-- Returns the seller's user id or raises.
create function private.resolve_seller(p_tenant_id uuid, p_pos_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_role public.app_role := private.member_role(p_tenant_id, auth.uid());
  v_seller uuid;
begin
  if v_caller_role is null then
    raise exception 'No perteneces a esta empresa' using errcode = 'insufficient_privilege';
  end if;

  if not private.module_enabled(p_tenant_id, 'pos') then
    raise exception 'El módulo de punto de venta no está activo' using errcode = 'insufficient_privilege';
  end if;

  if p_pos_token is null then
    if v_caller_role = 'station' then
      raise exception 'Ingresa tu PIN para continuar' using errcode = 'insufficient_privilege';
    end if;
    return auth.uid();
  end if;

  select s.seller_id into v_seller
  from private.pos_sessions s
  where s.token_hash = extensions.digest(p_pos_token, 'sha256')
    and s.tenant_id = p_tenant_id
    and s.device_user_id = auth.uid()
    and s.revoked_at is null
    and s.expires_at > now();

  if v_seller is null
     or coalesce(private.member_role(p_tenant_id, v_seller)::text, 'station') = 'station' then
    raise exception 'Tu sesión del punto de venta expiró. Ingresa tu PIN de nuevo'
      using errcode = 'insufficient_privilege';
  end if;

  return v_seller;
end;
$$;

-- ---------------------------------------------------------------------
-- Water helpers
-- ---------------------------------------------------------------------

-- Takes liters from the filtered tanks as one group (fullest first).
-- Returns true when there was not enough water (warning).
create function private.take_filtered_water(
  p_tenant_id uuid,
  p_liters numeric,
  p_kind text,
  p_sale_id uuid,
  p_batch_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_available numeric;
  v_remaining numeric := p_liters;
  v_take numeric;
  v_tank record;
  v_short boolean := false;
begin
  if p_liters <= 0 then
    return false;
  end if;

  if not private.module_enabled(p_tenant_id, 'water_inventory') then
    return false;  -- tenant does not track water
  end if;

  -- Lock in a stable order to avoid deadlocks between concurrent sales.
  perform 1 from public.tanks
  where tenant_id = p_tenant_id and water_type = 'filtered' and is_active
  order by id for update;

  select coalesce(sum(greatest(level_l, 0)), 0) into v_available
  from public.tanks
  where tenant_id = p_tenant_id and water_type = 'filtered' and is_active;

  if not exists (select 1 from public.tanks
                 where tenant_id = p_tenant_id and water_type = 'filtered' and is_active) then
    raise exception 'No hay tanques de agua filtrada configurados' using errcode = 'check_violation';
  end if;

  if v_available < p_liters then
    if private.block_on_insufficient(p_tenant_id) then
      raise exception 'No hay suficiente agua filtrada: faltan % L', round(p_liters - v_available, 1)
        using errcode = 'check_violation';
    end if;
    v_short := true;
  end if;

  for v_tank in
    select id, level_l from public.tanks
    where tenant_id = p_tenant_id and water_type = 'filtered' and is_active
    order by level_l desc, id
  loop
    exit when v_remaining <= 0;
    v_take := least(greatest(v_tank.level_l, 0), v_remaining);
    if v_take > 0 then
      update public.tanks set level_l = level_l - v_take where id = v_tank.id;
      insert into public.water_movements (tenant_id, tank_id, kind, liters, level_after, sale_id, batch_id, created_by)
      values (p_tenant_id, v_tank.id, p_kind, -v_take, v_tank.level_l - v_take, p_sale_id, p_batch_id, auth.uid());
      v_remaining := v_remaining - v_take;
    end if;
  end loop;

  -- Shortfall (warn mode): the fullest tank goes negative so the gap is visible.
  if v_remaining > 0 then
    select id, level_l into v_tank from public.tanks
    where tenant_id = p_tenant_id and water_type = 'filtered' and is_active
    order by level_l desc, id limit 1;

    update public.tanks set level_l = level_l - v_remaining where id = v_tank.id;
    insert into public.water_movements (tenant_id, tank_id, kind, liters, level_after, sale_id, batch_id, created_by)
    values (p_tenant_id, v_tank.id, p_kind, -v_remaining, v_tank.level_l - v_remaining, p_sale_id, p_batch_id, auth.uid());
  end if;

  return v_short;
end;
$$;

-- Moves product stock and logs it. Returns true when stock was insufficient.
create function private.move_stock(
  p_tenant_id uuid,
  p_product_id uuid,
  p_qty numeric,
  p_kind text,
  p_sale_id uuid,
  p_batch_id uuid,
  p_note text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before numeric;
  v_name text;
  v_short boolean := false;
begin
  select stock_qty, name into v_before, v_name
  from public.products where id = p_product_id and tenant_id = p_tenant_id
  for update;

  if p_qty < 0 and v_before + p_qty < 0 then
    if private.block_on_insufficient(p_tenant_id) then
      raise exception 'No hay suficiente "%" en existencia (quedan %)', v_name, v_before
        using errcode = 'check_violation';
    end if;
    v_short := true;
  end if;

  update public.products set stock_qty = v_before + p_qty where id = p_product_id;

  insert into public.stock_movements (tenant_id, product_id, kind, qty, qty_after, sale_id, batch_id, note, created_by)
  values (p_tenant_id, p_product_id, p_kind, p_qty, v_before + p_qty, p_sale_id, p_batch_id, p_note, auth.uid());

  return v_short;
end;
$$;

-- ---------------------------------------------------------------------
-- Delivery note helpers
-- ---------------------------------------------------------------------
create function private.note_signature(p_sale_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant uuid;
  v_key bytea;
begin
  select tenant_id into v_tenant from public.sales where id = p_sale_id;
  if v_tenant is null then
    return null;
  end if;

  insert into private.tenant_secrets (tenant_id) values (v_tenant) on conflict do nothing;
  select note_key into v_key from private.tenant_secrets where tenant_id = v_tenant;

  return left(encode(extensions.hmac(p_sale_id::text::bytea, v_key, 'sha256'), 'hex'), 24);
end;
$$;

create function private.note_json(p_sale_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'number', s.number,
    'status', s.status,
    'created_at', s.created_at,
    'timezone', t.timezone,
    'company', jsonb_build_object(
      'name', t.name, 'legal_name', t.legal_name, 'tax_id', t.tax_id,
      'phone', t.phone, 'address', t.address),
    'seller', split_part(coalesce(nullif(p.full_name, ''), 'Vendedor'), ' ', 1),
    'customer_name', s.customer_name,
    'rate_ves', s.rate_ves,
    'rate_date', s.rate_date,
    'total_usd', s.total_usd,
    'total_ves', s.total_ves,
    'paid_usd', s.paid_usd,
    'change_usd', s.change_usd,
    'change_ves', s.change_ves,
    'voided_at', s.voided_at,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', i.product_name, 'qty', i.qty,
        'unit_price_usd', i.unit_price_usd, 'line_total_usd', i.line_total_usd
      ) order by i.id), '[]'::jsonb)
      from public.sale_items i where i.sale_id = s.id),
    'payments', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'method', sp.method, 'currency', sp.currency, 'amount', sp.amount
      ) order by sp.id), '[]'::jsonb)
      from public.sale_payments sp where sp.sale_id = s.id)
  )
  from public.sales s
  join public.tenants t on t.id = s.tenant_id
  left join public.profiles p on p.id = s.seller_id
  where s.id = p_sale_id;
$$;

-- ---------------------------------------------------------------------
-- Audit triggers for the new configuration tables and sales
-- ---------------------------------------------------------------------
create trigger products_audit after insert or update or delete on public.products
  for each row execute function private.audit_row();
create trigger product_recipes_audit after insert or update or delete on public.product_recipes
  for each row execute function private.audit_row();
create trigger tanks_audit after insert or update or delete on public.tanks
  for each row execute function private.audit_row();
create trigger exchange_rates_audit after insert or update or delete on public.exchange_rates
  for each row execute function private.audit_row();
create trigger sales_audit after insert or update on public.sales
  for each row execute function private.audit_row();
create trigger sale_payments_audit after update on public.sale_payments
  for each row execute function private.audit_row();

-- audit_row() uses "id" or tenant_id+user_id/module_code as record id;
-- product_recipes has no id column, so teach it product_id.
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
  if tg_op = 'UPDATE' and (v_old - 'updated_at') = (v_new - 'updated_at') then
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

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.exchange_rates     enable row level security;
alter table public.products           enable row level security;
alter table public.tanks              enable row level security;
alter table public.product_recipes    enable row level security;
alter table public.sales              enable row level security;
alter table public.sale_items         enable row level security;
alter table public.sale_payments      enable row level security;
alter table public.production_batches enable row level security;
alter table public.water_movements    enable row level security;
alter table public.stock_movements    enable row level security;

revoke all on public.exchange_rates, public.products, public.tanks, public.product_recipes,
  public.sales, public.sale_items, public.sale_payments, public.production_batches,
  public.water_movements, public.stock_movements
  from anon, authenticated;

-- Exchange rates: every member reads; writes only through RPCs.
grant select on public.exchange_rates to authenticated;
create policy exchange_rates_select on public.exchange_rates
  for select to authenticated
  using (tenant_id in (select private.my_tenant_ids()) and (select private.module_enabled(tenant_id, 'pos')));

-- Products: members read; owner/admin create and edit (never stock_qty directly).
grant select on public.products to authenticated;
grant insert (tenant_id, name, price_usd, shortcut, stock_mode, unit_label, sort_order, is_active)
  on public.products to authenticated;
grant update (name, price_usd, shortcut, stock_mode, unit_label, sort_order, is_active)
  on public.products to authenticated;

create policy products_select on public.products
  for select to authenticated
  using (tenant_id in (select private.my_tenant_ids()) and (select private.module_enabled(tenant_id, 'pos')));
create policy products_insert on public.products
  for insert to authenticated
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
              and (select private.module_enabled(tenant_id, 'pos')));
create policy products_update on public.products
  for update to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
         and (select private.module_enabled(tenant_id, 'pos')))
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])));

-- Tanks: members read; owner/admin configure (level only through RPCs).
grant select on public.tanks to authenticated;
grant insert (tenant_id, name, capacity_l, water_type, sort_order, is_active) on public.tanks to authenticated;
grant update (name, capacity_l, water_type, sort_order, is_active) on public.tanks to authenticated;

create policy tanks_select on public.tanks
  for select to authenticated
  using (tenant_id in (select private.my_tenant_ids())
         and (select private.module_enabled(tenant_id, 'water_inventory')));
create policy tanks_insert on public.tanks
  for insert to authenticated
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
              and (select private.module_enabled(tenant_id, 'water_inventory')));
create policy tanks_update on public.tanks
  for update to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
         and (select private.module_enabled(tenant_id, 'water_inventory')))
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])));

-- Recipes: members read; owner/admin manage.
grant select, delete on public.product_recipes to authenticated;
grant insert (product_id, tenant_id, liters_per_unit, consumed_at, apply_loss) on public.product_recipes to authenticated;
grant update (liters_per_unit, consumed_at, apply_loss) on public.product_recipes to authenticated;

create policy product_recipes_select on public.product_recipes
  for select to authenticated
  using (tenant_id in (select private.my_tenant_ids())
         and (select private.module_enabled(tenant_id, 'water_inventory')));
create policy product_recipes_write on public.product_recipes
  for all to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
         and (select private.module_enabled(tenant_id, 'water_inventory')))
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
              and (select private.module_enabled(tenant_id, 'water_inventory')));

-- Sales: owner/admin see all; a seller sees their own; a station sees what it
-- recorded in the last 24 h. No direct writes at all.
grant select on public.sales, public.sale_items, public.sale_payments to authenticated;

create function private.can_see_sale(p_tenant_id uuid, p_seller_id uuid, p_recorded_by uuid, p_created_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.module_enabled(p_tenant_id, 'pos') and (
    private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[])
    or (p_seller_id = auth.uid() and private.has_role(p_tenant_id, array['seller']::public.app_role[]))
    or (p_recorded_by = auth.uid() and p_created_at > now() - interval '24 hours'
        and private.has_role(p_tenant_id, array['station']::public.app_role[]))
  );
$$;

create policy sales_select on public.sales
  for select to authenticated
  using ((select private.can_see_sale(tenant_id, seller_id, recorded_by, created_at)));

create policy sale_items_select on public.sale_items
  for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id));  -- inherits sales RLS

create policy sale_payments_select on public.sale_payments
  for select to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_id));

-- Movement logs: owner/admin only.
grant select on public.production_batches, public.water_movements, public.stock_movements to authenticated;

create policy production_batches_select on public.production_batches
  for select to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])));
create policy water_movements_select on public.water_movements
  for select to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])));
create policy stock_movements_select on public.stock_movements
  for select to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[])));

-- ---------------------------------------------------------------------
-- RPC: exchange rate
-- ---------------------------------------------------------------------
create function public.get_current_rate(p_tenant_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('rate_ves', r.rate_ves, 'rate_date', r.rate_date, 'source', r.source)
  from private.current_rate(p_tenant_id) r
  where p_tenant_id in (select private.my_tenant_ids());
$$;

create function public.set_manual_rate(p_tenant_id uuid, p_rate_ves numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'Solo el dueño o un administrador puede fijar la tasa'
      using errcode = 'insufficient_privilege';
  end if;
  if p_rate_ves is null or p_rate_ves <= 0 or p_rate_ves >= 1000000000 then
    raise exception 'La tasa no es válida' using errcode = 'check_violation';
  end if;

  insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source)
  values (p_tenant_id, private.tenant_today(p_tenant_id), round(p_rate_ves, 4), 'manual')
  on conflict (tenant_id, rate_date, source)
  do update set rate_ves = excluded.rate_ves, created_by = auth.uid(), created_at = now();
end;
$$;

-- Back to the automatic BCV rate for today.
create function public.clear_manual_rate(p_tenant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'Solo el dueño o un administrador puede cambiar la tasa'
      using errcode = 'insufficient_privilege';
  end if;
  -- The deleted row stays recorded in audit_log.
  delete from public.exchange_rates
  where tenant_id = p_tenant_id and source = 'manual'
    and rate_date = private.tenant_today(p_tenant_id);
end;
$$;

-- Called by the daily BCV job with the service role key (never from the browser).
create function public.ingest_bcv_rate(p_rate_date date, p_rate_ves numeric)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_rate_ves is null or p_rate_ves <= 0 or p_rate_ves >= 1000000000 then
    raise exception 'Invalid rate' using errcode = 'check_violation';
  end if;
  if p_rate_date is null or p_rate_date > current_date + 7 or p_rate_date < current_date - 30 then
    raise exception 'Invalid rate date' using errcode = 'check_violation';
  end if;

  insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source, created_by)
  select t.id, p_rate_date, round(p_rate_ves, 4), 'bcv', null
  from public.tenants t
  where t.is_active
  on conflict (tenant_id, rate_date, source) do update set rate_ves = excluded.rate_ves;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: PIN
-- ---------------------------------------------------------------------
create function public.set_member_pin(p_tenant_id uuid, p_user_id uuid, p_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := private.member_role(p_tenant_id, p_user_id);
begin
  if not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'Solo el dueño o un administrador puede asignar PIN'
      using errcode = 'insufficient_privilege';
  end if;
  if v_role is null then
    raise exception 'Esa persona no pertenece a la empresa' using errcode = 'foreign_key_violation';
  end if;
  if v_role = 'station' then
    raise exception 'Una estación no lleva PIN' using errcode = 'check_violation';
  end if;
  if v_role = 'owner' and not private.has_role(p_tenant_id, array['owner']::public.app_role[]) then
    raise exception 'Solo el dueño puede cambiar el PIN de un dueño' using errcode = 'insufficient_privilege';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then
    raise exception 'El PIN debe tener 4 números' using errcode = 'check_violation';
  end if;
  if p_pin in ('0000', '1111', '2222', '3333', '4444', '5555', '6666', '7777', '8888', '9999', '1234', '4321') then
    raise exception 'Ese PIN es muy fácil de adivinar' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.tenant_members
    where tenant_id = p_tenant_id and user_id <> p_user_id and is_active
      and pin_hash is not null and pin_hash = extensions.crypt(p_pin, pin_hash)
  ) then
    raise exception 'Ese PIN ya lo usa otra persona' using errcode = 'unique_violation';
  end if;

  update public.tenant_members
  set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8))
  where tenant_id = p_tenant_id and user_id = p_user_id;
end;
$$;

-- Unlocks the POS on the current device. Never raises on a wrong PIN so the
-- failed attempt is committed (brute-force lockout: 5 failures / 5 minutes).
create function public.pos_unlock(p_tenant_id uuid, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_failures integer;
  v_seller record;
  v_token text;
  v_expires timestamptz := now() + interval '12 hours';
begin
  if private.member_role(p_tenant_id, auth.uid()) is null then
    raise exception 'No perteneces a esta empresa' using errcode = 'insufficient_privilege';
  end if;
  if not private.module_enabled(p_tenant_id, 'pos') then
    raise exception 'El módulo de punto de venta no está activo' using errcode = 'insufficient_privilege';
  end if;

  select count(*) into v_failures
  from private.pin_attempts
  where tenant_id = p_tenant_id and device_user_id = auth.uid()
    and not success and created_at > now() - interval '5 minutes';

  if v_failures >= 5 then
    return jsonb_build_object('ok', false, 'error', 'locked',
      'message', 'Demasiados intentos. Espera 5 minutos.');
  end if;

  select m.user_id, coalesce(nullif(p.full_name, ''), 'Vendedor') as full_name, m.role
  into v_seller
  from public.tenant_members m
  left join public.profiles p on p.id = m.user_id
  where m.tenant_id = p_tenant_id and m.is_active and m.role <> 'station'
    and m.pin_hash is not null
    and p_pin ~ '^[0-9]{4}$'
    and m.pin_hash = extensions.crypt(p_pin, m.pin_hash)
  limit 1;

  insert into private.pin_attempts (tenant_id, device_user_id, success)
  values (p_tenant_id, auth.uid(), v_seller.user_id is not null);

  if v_seller.user_id is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_pin',
      'message', 'PIN incorrecto', 'remaining', greatest(0, 4 - v_failures));
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.pos_sessions (token_hash, tenant_id, seller_id, device_user_id, expires_at)
  values (extensions.digest(v_token, 'sha256'), p_tenant_id, v_seller.user_id, auth.uid(), v_expires);

  return jsonb_build_object(
    'ok', true, 'token', v_token, 'expires_at', v_expires,
    'seller_id', v_seller.user_id, 'seller_name', v_seller.full_name, 'role', v_seller.role);
end;
$$;

create function public.pos_lock(p_pos_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.pos_sessions set revoked_at = now()
  where token_hash = extensions.digest(p_pos_token, 'sha256')
    and device_user_id = auth.uid() and revoked_at is null;
$$;

-- ---------------------------------------------------------------------
-- RPC: create sale (the critical one)
--
-- p_items    : [{"product_id": uuid, "qty": number}]
-- p_payments : [{"method": text, "amount": number, "reference": text?}]
--   card / mobile_payment / cash_ves are in Bs; cash_usd / usdt in USD.
-- p_change_usd / p_change_ves : change handed back, in each currency.
-- p_sale_id  : generated by the client so a retry never duplicates a sale.
-- ---------------------------------------------------------------------
create function public.create_sale(
  p_tenant_id uuid,
  p_sale_id uuid,
  p_items jsonb,
  p_payments jsonb,
  p_change_usd numeric default 0,
  p_change_ves numeric default 0,
  p_pos_token text default null,
  p_customer_name text default null,
  p_customer_phone text default null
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
    rate_ves, rate_date, total_usd, total_ves, paid_usd, change_usd, change_ves)
  values (p_sale_id, p_tenant_id, v_number, v_seller, auth.uid(),
    nullif(left(btrim(p_customer_name), 80), ''), p_customer_phone,
    v_rate.rate_ves, v_rate.rate_date, v_total_usd, round(v_total_usd * v_rate.rate_ves, 2),
    round(v_paid_usd, 2), round(coalesce(p_change_usd, 0), 2), round(coalesce(p_change_ves, 0), 2));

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
-- RPC: void a sale (never delete). Reverses water and stock exactly.
-- ---------------------------------------------------------------------
create function public.void_sale(p_sale_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale record;
  v_mov record;
begin
  select * into v_sale from public.sales where id = p_sale_id for update;

  if v_sale.id is null
     or not private.has_role(v_sale.tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'Solo el dueño o un administrador puede anular ventas'
      using errcode = 'insufficient_privilege';
  end if;
  if v_sale.status = 'voided' then
    raise exception 'Esta venta ya fue anulada' using errcode = 'check_violation';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 or char_length(p_reason) > 300 then
    raise exception 'Escribe el motivo de la anulación (mínimo 5 letras)' using errcode = 'check_violation';
  end if;

  -- Water goes back to the same tanks it came from.
  for v_mov in
    select tank_id, sum(liters) as liters from public.water_movements
    where sale_id = p_sale_id and kind = 'sale' group by tank_id
  loop
    update public.tanks set level_l = level_l - v_mov.liters where id = v_mov.tank_id;
    insert into public.water_movements (tenant_id, tank_id, kind, liters, level_after, sale_id, note, created_by)
    select v_sale.tenant_id, v_mov.tank_id, 'sale_void', -v_mov.liters, t.level_l, p_sale_id,
           'Anulación venta #' || v_sale.number, auth.uid()
    from public.tanks t where t.id = v_mov.tank_id;
  end loop;

  for v_mov in
    select product_id, sum(qty) as qty from public.stock_movements
    where sale_id = p_sale_id and kind = 'sale' group by product_id
  loop
    perform private.move_stock(v_sale.tenant_id, v_mov.product_id, -v_mov.qty, 'sale_void',
      p_sale_id, null, 'Anulación venta #' || v_sale.number);
  end loop;

  update public.sales
  set status = 'voided', voided_at = now(), voided_by = auth.uid(), void_reason = btrim(p_reason)
  where id = p_sale_id;
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: water operations
-- ---------------------------------------------------------------------
create function private.require_water_operator(p_tenant_id uuid, p_admin_only boolean)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.module_enabled(p_tenant_id, 'water_inventory') then
    raise exception 'El módulo de inventario de agua no está activo' using errcode = 'insufficient_privilege';
  end if;
  if not private.has_role(p_tenant_id,
       case when p_admin_only then array['owner', 'admin']::public.app_role[]
            else array['owner', 'admin', 'seller']::public.app_role[] end) then
    raise exception 'No tienes permiso para registrar movimientos de agua'
      using errcode = 'insufficient_privilege';
  end if;
end;
$$;

-- Cistern delivery into a raw tank.
create function public.record_cistern_fill(p_tank_id uuid, p_liters numeric, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tank record;
begin
  select * into v_tank from public.tanks where id = p_tank_id and is_active for update;
  if v_tank.id is null then
    raise exception 'El tanque no existe' using errcode = 'foreign_key_violation';
  end if;
  perform private.require_water_operator(v_tank.tenant_id, false);

  if v_tank.water_type <> 'raw' then
    raise exception 'La cisterna solo llena tanques de agua cruda' using errcode = 'check_violation';
  end if;
  if p_liters is null or p_liters <= 0 then
    raise exception 'Los litros deben ser mayores que cero' using errcode = 'check_violation';
  end if;
  if greatest(v_tank.level_l, 0) + p_liters > v_tank.capacity_l then
    raise exception 'No caben: el tanque "%" tiene espacio para % L', v_tank.name,
      round(v_tank.capacity_l - greatest(v_tank.level_l, 0), 1) using errcode = 'check_violation';
  end if;

  update public.tanks set level_l = level_l + p_liters where id = p_tank_id;
  insert into public.water_movements (tenant_id, tank_id, kind, liters, level_after, note, created_by)
  values (v_tank.tenant_id, p_tank_id, 'cistern_fill', p_liters, v_tank.level_l + p_liters,
          nullif(left(btrim(p_note), 200), ''), auth.uid());
end;
$$;

-- Filtration = transfer from a raw tank to a filtered tank.
create function public.record_filtration(p_from_tank_id uuid, p_to_tank_id uuid, p_liters numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from record;
  v_to record;
begin
  -- Lock both in a stable order.
  perform 1 from public.tanks where id in (p_from_tank_id, p_to_tank_id) order by id for update;
  select * into v_from from public.tanks where id = p_from_tank_id and is_active;
  select * into v_to from public.tanks where id = p_to_tank_id and is_active;

  if v_from.id is null or v_to.id is null or v_from.tenant_id <> v_to.tenant_id then
    raise exception 'Tanques no válidos' using errcode = 'foreign_key_violation';
  end if;
  perform private.require_water_operator(v_from.tenant_id, false);

  if v_from.water_type <> 'raw' or v_to.water_type <> 'filtered' then
    raise exception 'El filtrado va de un tanque crudo a uno filtrado' using errcode = 'check_violation';
  end if;
  if p_liters is null or p_liters <= 0 then
    raise exception 'Los litros deben ser mayores que cero' using errcode = 'check_violation';
  end if;
  if v_from.level_l < p_liters and private.block_on_insufficient(v_from.tenant_id) then
    raise exception 'El tanque "%" solo tiene % L', v_from.name, round(v_from.level_l, 1)
      using errcode = 'check_violation';
  end if;
  if greatest(v_to.level_l, 0) + p_liters > v_to.capacity_l then
    raise exception 'No caben: el tanque "%" tiene espacio para % L', v_to.name,
      round(v_to.capacity_l - greatest(v_to.level_l, 0), 1) using errcode = 'check_violation';
  end if;

  update public.tanks set level_l = level_l - p_liters where id = p_from_tank_id;
  update public.tanks set level_l = level_l + p_liters where id = p_to_tank_id;

  insert into public.water_movements (tenant_id, tank_id, kind, liters, level_after, created_by) values
    (v_from.tenant_id, p_from_tank_id, 'filtration_out', -p_liters, v_from.level_l - p_liters, auth.uid()),
    (v_from.tenant_id, p_to_tank_id, 'filtration_in', p_liters, v_to.level_l + p_liters, auth.uid());
end;
$$;

-- Physical measurement: set the real level (owner/admin), keeping the difference logged.
create function public.adjust_tank_level(p_tank_id uuid, p_level_l numeric, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tank record;
begin
  select * into v_tank from public.tanks where id = p_tank_id for update;
  if v_tank.id is null then
    raise exception 'El tanque no existe' using errcode = 'foreign_key_violation';
  end if;
  perform private.require_water_operator(v_tank.tenant_id, true);

  if p_level_l is null or p_level_l < 0 or p_level_l > v_tank.capacity_l then
    raise exception 'El nivel debe estar entre 0 y % L', v_tank.capacity_l using errcode = 'check_violation';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'Escribe el motivo del ajuste' using errcode = 'check_violation';
  end if;
  if p_level_l = v_tank.level_l then
    return;
  end if;

  update public.tanks set level_l = p_level_l where id = p_tank_id;
  insert into public.water_movements (tenant_id, tank_id, kind, liters, level_after, note, created_by)
  values (v_tank.tenant_id, p_tank_id, 'adjustment', p_level_l - v_tank.level_l, p_level_l,
          left(btrim(p_reason), 200), auth.uid());
end;
$$;

-- Physical count of a stock product (owner/admin).
create function public.adjust_stock(p_product_id uuid, p_qty numeric, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product record;
begin
  select * into v_product from public.products where id = p_product_id;
  if v_product.id is null
     or not private.has_role(v_product.tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'Solo el dueño o un administrador puede ajustar existencias'
      using errcode = 'insufficient_privilege';
  end if;
  if v_product.stock_mode <> 'units' then
    raise exception 'Este producto no lleva existencias' using errcode = 'check_violation';
  end if;
  if p_qty is null or p_qty < 0 or p_qty > 1000000 then
    raise exception 'La cantidad no es válida' using errcode = 'check_violation';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'Escribe el motivo del ajuste' using errcode = 'check_violation';
  end if;
  if p_qty = v_product.stock_qty then
    return;
  end if;

  perform private.move_stock(v_product.tenant_id, p_product_id, p_qty - v_product.stock_qty,
    'adjustment', null, null, left(btrim(p_reason), 200));
end;
$$;

-- Ice (or any product made from filtered water): takes water, adds stock.
create function public.record_production(p_product_id uuid, p_qty numeric, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product record;
  v_recipe record;
  v_batch uuid;
  v_liters numeric;
  v_warning boolean;
begin
  select * into v_product from public.products where id = p_product_id and is_active;
  if v_product.id is null then
    raise exception 'El producto no existe' using errcode = 'foreign_key_violation';
  end if;
  perform private.require_water_operator(v_product.tenant_id, false);

  select * into v_recipe from public.product_recipes where product_id = p_product_id;
  if v_recipe.product_id is null or v_recipe.consumed_at <> 'production' then
    raise exception 'Este producto no se produce por lotes' using errcode = 'check_violation';
  end if;
  if p_qty is null or p_qty <= 0 or p_qty > 100000 or p_qty <> trunc(p_qty) then
    raise exception 'La cantidad debe ser un número entero mayor que cero' using errcode = 'check_violation';
  end if;

  v_liters := v_recipe.liters_per_unit * p_qty;

  insert into public.production_batches (tenant_id, product_id, qty, liters_used, note, created_by)
  values (v_product.tenant_id, p_product_id, p_qty, v_liters, nullif(left(btrim(p_note), 200), ''), auth.uid())
  returning id into v_batch;

  v_warning := private.take_filtered_water(v_product.tenant_id, v_liters, 'production', null, v_batch);
  perform private.move_stock(v_product.tenant_id, p_product_id, p_qty, 'production', null, v_batch, null);

  return jsonb_build_object('batch_id', v_batch, 'liters', v_liters, 'water_warning', v_warning);
end;
$$;

-- ---------------------------------------------------------------------
-- RPC: delivery notes
-- ---------------------------------------------------------------------

-- For staff that can see the sale (RLS on sales decides).
create function public.get_sale_note(p_sale_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale record;
begin
  select tenant_id, seller_id, recorded_by, created_at into v_sale from public.sales where id = p_sale_id;
  if v_sale.tenant_id is null
     or not private.can_see_sale(v_sale.tenant_id, v_sale.seller_id, v_sale.recorded_by, v_sale.created_at) then
    raise exception 'No puedes ver esta venta' using errcode = 'insufficient_privilege';
  end if;
  return private.note_json(p_sale_id) || jsonb_build_object('signature', private.note_signature(p_sale_id));
end;
$$;

-- Public verification page /v/:id?s=signature (QR on the note). Anyone with
-- the signed link can see that single note; nothing else.
create function public.get_public_note(p_sale_id uuid, p_signature text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_sale_id is null or p_signature is null or p_signature !~ '^[0-9a-f]{24}$' then
    return null;
  end if;
  if private.note_signature(p_sale_id) is distinct from p_signature then
    return null;
  end if;
  return private.note_json(p_sale_id);
end;
$$;

-- ---------------------------------------------------------------------
-- Context: stations land on the POS; expose role in get_my_context (already).
-- Function privileges
-- ---------------------------------------------------------------------
revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
-- These private helpers mutate data; only reachable through the public RPCs.
revoke execute on function
  private.next_number(uuid, text),
  private.take_filtered_water(uuid, numeric, text, uuid, uuid),
  private.move_stock(uuid, uuid, numeric, text, uuid, uuid, text),
  private.note_signature(uuid)
from authenticated;
revoke all on all tables in schema private from public, anon, authenticated;

revoke all on function
  public.get_current_rate(uuid),
  public.set_manual_rate(uuid, numeric),
  public.clear_manual_rate(uuid),
  public.ingest_bcv_rate(date, numeric),
  public.set_member_pin(uuid, uuid, text),
  public.pos_unlock(uuid, text),
  public.pos_lock(text),
  public.create_sale(uuid, uuid, jsonb, jsonb, numeric, numeric, text, text, text),
  public.void_sale(uuid, text),
  public.record_cistern_fill(uuid, numeric, text),
  public.record_filtration(uuid, uuid, numeric),
  public.adjust_tank_level(uuid, numeric, text),
  public.adjust_stock(uuid, numeric, text),
  public.record_production(uuid, numeric, text),
  public.get_sale_note(uuid),
  public.get_public_note(uuid, text)
from public, anon, authenticated;

grant execute on function
  public.get_current_rate(uuid),
  public.set_manual_rate(uuid, numeric),
  public.clear_manual_rate(uuid),
  public.set_member_pin(uuid, uuid, text),
  public.pos_unlock(uuid, text),
  public.pos_lock(text),
  public.create_sale(uuid, uuid, jsonb, jsonb, numeric, numeric, text, text, text),
  public.void_sale(uuid, text),
  public.record_cistern_fill(uuid, numeric, text),
  public.record_filtration(uuid, uuid, numeric),
  public.adjust_tank_level(uuid, numeric, text),
  public.adjust_stock(uuid, numeric, text),
  public.record_production(uuid, numeric, text),
  public.get_sale_note(uuid),
  public.get_public_note(uuid, text)
to authenticated;

-- Public note check works without signing in.
grant execute on function public.get_public_note(uuid, text) to anon;

-- Only the BCV job (service role) can load official rates.
grant execute on function public.ingest_bcv_rate(date, numeric) to service_role;
