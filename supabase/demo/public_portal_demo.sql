begin;

do $$
declare
  demo_tenant uuid;
  demo_owner uuid;
begin
  perform pg_advisory_xact_lock(hashtext('llenapp:demo-llenapp'));
  select id into demo_tenant from public.tenants where slug = 'demo-llenapp';
  if found then
    if not exists (
      select 1 from public.tenants where id = demo_tenant
        and settings ->> 'public_demo' = 'true'
    ) then
      raise exception 'La direcci?n demo-llenapp ya pertenece a otra empresa';
    end if;
    return;
  end if;

  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token,
    email_change_token_new, email_change
  ) values (
    '00000000-0000-0000-0000-000000000000', gen_random_uuid(),
    'authenticated', 'authenticated', 'owner@demo-llenapp.invalid', '', now(),
    '{"provider":"email","providers":["email"],"pin_only":true}', '{"full_name":"LlenApp Demo"}',
    '', '', '', ''
  ) returning id into demo_owner;

  demo_tenant := public.control_create_tenant('Agua Cristalina (demo)', 'demo-llenapp', demo_owner, 'pro');
  update public.tenants set settings = settings || '{"public_demo":true}'::jsonb where id = demo_tenant;
  insert into public.products (
    tenant_id, name, price_usd, delivery_price_usd, wholesale_price_usd, shortcut, sort_order, web_enabled
  ) values
    (demo_tenant, 'Recarga 19 L', 1.50, 2.00, 1.20, 1, 1, true),
    (demo_tenant, 'Recarga 12 L', 1.10, 1.50, 0.90, 2, 2, true),
    (demo_tenant, 'Agua 5 L', 0.85, 1.20, 0.70, 3, 3, true),
    (demo_tenant, 'Bolsa de hielo', 1.60, 2.10, 1.30, 4, 4, true);
end $$;

commit;
