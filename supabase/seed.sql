-- =====================================================================
-- LOCAL DEVELOPMENT SEED ONLY. Never run against production.
-- Runs automatically on `npx supabase db reset`.
--
-- Test users (password for all: local-dev-2026):
--   superadmin@local.test          platform admin
--   dueno@aguadeliveri.test        owner of AguaDeliveri
--   vendedor@aguadeliveri.test     seller (can_dispatch)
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
select pg_temp.seed_user('00000000-0000-4000-a000-000000000002', 'dueno@aguadeliveri.test', 'Dueño AguaDeliveri');
select pg_temp.seed_user('00000000-0000-4000-a000-000000000003', 'vendedor@aguadeliveri.test', 'Vendedor Planta');

insert into public.platform_admins (user_id) values ('00000000-0000-4000-a000-000000000001');

insert into public.tenants (id, name, slug, legal_name, phone, address)
values (
  '10000000-0000-4000-a000-000000000001', 'AguaDeliveri', 'aguadeliveri',
  'AguaDeliveri (datos de prueba)', '+584120000000', 'Naguanagua, Carabobo'
);

insert into public.tenant_members (tenant_id, user_id, role, can_dispatch) values
  ('10000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000002', 'owner', false),
  ('10000000-0000-4000-a000-000000000001', '00000000-0000-4000-a000-000000000003', 'seller', true);

-- Pilot gets Base + Pro.
insert into public.tenant_modules (tenant_id, module_code)
select '10000000-0000-4000-a000-000000000001', code
from public.modules
where tier in ('base', 'pro');
