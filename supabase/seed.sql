-- =====================================================================
-- LOCAL DEVELOPMENT SEED ONLY. Never run against production.
-- Runs automatically on `npx supabase db reset`.
--
-- Test users (password for all: local-dev-2026):
--   superadmin@local.test          platform admin
--   dueno@agualivery.test        owner of Agualivery
--   vendedor@agualivery.test     seller (can_dispatch)
--   estacion@agualivery.test     station (plant laptop: POS only)
--
-- POS PINs (local only): owner 1357, seller 2580
-- Prices and the exchange rate below are FICTITIOUS sample values.
-- =====================================================================

create or replace function pg_temp.seed_user(p_id uuid, p_email text, p_full_name text)
returns void
language sql
as $$
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt('local-dev-2026', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', p_full_name),
    now(), now(), '', '', '', ''
  );
  insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (
    gen_random_uuid(), p_id::text, p_id,
    jsonb_build_object('sub', p_id::text, 'email', p_email, 'email_verified', true),
    'email', now(), now(), now()
  );
$$;

select pg_temp.seed_user('00000000-0000-4000-a000-000000000001', 'superadmin@local.test', 'Administrador Plataforma');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000002', 'dueno@agualivery.test', 'Dueño Agualivery');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000003', 'vendedor@agualivery.test', 'Vendedor Planta');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000004', 'estacion@agualivery.test', 'Laptop Planta');

insert into public.platform_admins (user_id) values ('00000000-0000-4000-a000-000000000001');

insert into public.tenants (id, name, slug, legal_name, phone, address)
values (
  '10000000-0000-4000-a000-000000000001', 'Agualivery', 'agualivery',
  'Agualivery (datos de prueba)', '+584120000000', 'Naguanagua, Carabobo'
);

insert into public.tenant_members (tenant_id, user_id, role, can_dispatch) values
  ('10000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000002', 'owner', false),
  ('10000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000003', 'seller', true),
  ('10000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000004', 'station', false);

update public.tenant_members
set pin_hash = extensions.crypt(case user_id
      when '00000000-0000-4000-a000-000000000002' then '1357'
      else '2580' end, extensions.gen_salt('bf', 8))
where user_id in ('00000000-0000-4000-a000-000000000002', '00000000-0000-4000-a000-000000000003');

-- Pilot gets Base + Pro.
insert into public.tenant_modules (tenant_id, module_code)
select '10000000-0000-4000-a000-000000000001', code
from public.modules
where tier in ('base', 'pro');

-- ---------------------------------------------------------------------
-- Phase 1 sample data
-- ---------------------------------------------------------------------
insert into public.exchange_rates (tenant_id, rate_date, rate_ves, source)
values ('10000000-0000-4000-a000-000000000001', (now() at time zone 'America/Caracas')::date, 200.0000, 'bcv');

-- 11 tanks: 2 x 1.000 L filtered, 3 x 1.000 L + 5 x 1.200 L + 1 x 500 L raw.
insert into public.tanks (tenant_id, name, capacity_l, water_type, level_l, sort_order)
select '10000000-0000-4000-a000-000000000001', name, cap, kind, lvl, ord
from (values
  ('Filtrado 1', 1000, 'filtered', 800, 1),
  ('Filtrado 2', 1000, 'filtered', 650, 2),
  ('Crudo 1',    1000, 'raw', 900, 3),
  ('Crudo 2',    1000, 'raw', 900, 4),
  ('Crudo 3',    1000, 'raw', 400, 5),
  ('Crudo 4',    1200, 'raw', 1100, 6),
  ('Crudo 5',    1200, 'raw', 1000, 7),
  ('Crudo 6',    1200, 'raw', 600, 8),
  ('Crudo 7',    1200, 'raw', 0, 9),
  ('Crudo 8',    1200, 'raw', 0, 10),
  ('Crudo 9',     500, 'raw', 250, 11)
) as v(name, cap, kind, lvl, ord);

insert into public.products (id, tenant_id, name, price_usd, shortcut, stock_mode, stock_qty, unit_label, sort_order)
values
  ('20000000-0000-4000-a000-000000000001', '10000000-0000-4000-a000-000000000001', 'Recarga 19 L', 1.00, 1, 'none', 0, 'und', 1),
  ('20000000-0000-4000-a000-000000000002', '10000000-0000-4000-a000-000000000001', 'Recarga 12 L', 0.70, 2, 'none', 0, 'und', 2),
  ('20000000-0000-4000-a000-000000000003', '10000000-0000-4000-a000-000000000001', 'Recarga 5 L',  0.40, 3, 'none', 0, 'und', 3),
  ('20000000-0000-4000-a000-000000000004', '10000000-0000-4000-a000-000000000001', 'Hielo 1 kg',   0.80, 4, 'units', 30, 'bolsa', 4),
  ('20000000-0000-4000-a000-000000000005', '10000000-0000-4000-a000-000000000001', 'Hielo 3,5 kg', 2.00, 5, 'units', 15, 'bolsa', 5),
  ('20000000-0000-4000-a000-000000000006', '10000000-0000-4000-a000-000000000001', 'Hielo 7 kg',   3.50, 6, 'units', 8, 'bolsa', 6),
  ('20000000-0000-4000-a000-000000000007', '10000000-0000-4000-a000-000000000001', 'Tubo hielo 1 kg', 0.80, 7, 'units', 20, 'und', 7),
  ('20000000-0000-4000-a000-000000000008', '10000000-0000-4000-a000-000000000001', 'Botellón nuevo 19 L', 6.00, 8, 'units', 10, 'und', 8),
  ('20000000-0000-4000-a000-000000000009', '10000000-0000-4000-a000-000000000001', 'Tapa', 0.25, 9, 'units', 100, 'und', 9);

insert into public.product_recipes (product_id, tenant_id, liters_per_unit, consumed_at, apply_loss) values
  ('20000000-0000-4000-a000-000000000001', '10000000-0000-4000-a000-000000000001', 19, 'sale', true),
  ('20000000-0000-4000-a000-000000000002', '10000000-0000-4000-a000-000000000001', 12, 'sale', true),
  ('20000000-0000-4000-a000-000000000003', '10000000-0000-4000-a000-000000000001', 5, 'sale', true),
  ('20000000-0000-4000-a000-000000000004', '10000000-0000-4000-a000-000000000001', 1, 'production', false),
  ('20000000-0000-4000-a000-000000000005', '10000000-0000-4000-a000-000000000001', 3.5, 'production', false),
  ('20000000-0000-4000-a000-000000000006', '10000000-0000-4000-a000-000000000001', 7, 'production', false),
  ('20000000-0000-4000-a000-000000000007', '10000000-0000-4000-a000-000000000001', 1, 'production', false),
  ('20000000-0000-4000-a000-000000000008', '10000000-0000-4000-a000-000000000001', 19, 'sale', false);

-- Phase 3 sample data: products offered on the web portal and a delivery register.
update public.products set web_enabled = true
where tenant_id = '10000000-0000-4000-a000-000000000001'
  and (name like 'Recarga%' or name like 'Hielo%' or name like 'Botellón%');

insert into public.cash_registers (tenant_id, name, sort_order)
values ('10000000-0000-4000-a000-000000000001', 'Moto 1', 2);
