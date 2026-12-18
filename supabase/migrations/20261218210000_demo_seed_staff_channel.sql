-- Demo sample orders: orders.channel only accepts 'web' and 'staff'; phone orders are 'staff'.
-- Re-seeds the demo plant once so it opens with its sample orders.
create or replace function private.demo_seed(p_tenant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_zone uuid;
  v_slot uuid;
  v_refill uuid;
  v_small uuid;
begin
  if not exists (select 1 from public.tanks where tenant_id = p_tenant_id) then
    insert into public.tanks (tenant_id, name, capacity_l, water_type, level_l, sort_order) values
      (p_tenant_id, 'Tanque de agua cruda', 10000, 'raw', 7400, 1),
      (p_tenant_id, 'Tanque de agua filtrada', 5000, 'filtered', 3650, 2);
  end if;

  -- Each refill takes its liters from the filtered tank.
  insert into public.product_recipes (product_id, tenant_id, liters_per_unit, consumed_at, apply_loss)
  select p.id, p_tenant_id, r.liters, 'sale', true
  from public.products p
  join (values ('recarga 19 l', 19::numeric), ('recarga 12 l', 12), ('agua 5 l', 5)) as r(name, liters)
    on lower(p.name) = r.name
  where p.tenant_id = p_tenant_id
  on conflict do nothing;

  select id into v_zone from public.delivery_zones
  where tenant_id = p_tenant_id and is_active order by sort_order, name limit 1;
  select id into v_slot from public.delivery_slots
  where tenant_id = p_tenant_id and is_active order by sort_order, name limit 1;

  -- Fictitious customers: 0414-000-00xx numbers are not real lines.
  insert into public.customers (tenant_id, phone, name, address, zone_id, bottles_held, orders_count, last_order_at, notes)
  values
    (p_tenant_id, '584140000011', 'Carmen Rodríguez', 'Av. Principal, edificio Los Samanes, piso 3', v_zone, 2, 14, now() - interval '6 days', 'Cliente de ejemplo'),
    (p_tenant_id, '584140000012', 'Panadería La Espiga', 'Calle 5 con avenida 2, local 4', v_zone, 6, 31, now() - interval '2 days', 'Compra al mayor'),
    (p_tenant_id, '584140000013', 'José Gregorio Pérez', 'Urb. El Paraíso, casa 18', v_zone, 1, 7, now() - interval '12 days', 'Cliente de ejemplo'),
    (p_tenant_id, '584140000014', 'Bodega Don Luis', 'Sector La Pastora, calle Real', v_zone, 4, 22, now() - interval '9 days', 'Recordar los lunes'),
    (p_tenant_id, '584140000015', 'Ana Martínez', 'Res. Mirador, torre B, apto 7-2', v_zone, 1, 3, now() - interval '20 days', 'Cliente de ejemplo')
  on conflict (tenant_id, phone) do nothing;

  if exists (select 1 from public.orders where tenant_id = p_tenant_id) then
    return;
  end if;

  select id into v_refill from public.products
  where tenant_id = p_tenant_id and is_active and lower(name) = 'recarga 19 l' limit 1;
  select id into v_small from public.products
  where tenant_id = p_tenant_id and is_active and lower(name) = 'agua 5 l' limit 1;
  if v_refill is null then
    return;
  end if;

  -- Orders are optional decoration: a catalog edited by visitors must never stop the reset.
  begin
    perform private.insert_order(p_tenant_id, 'staff', '584140000011', 'Carmen Rodríguez',
      'Av. Principal, edificio Los Samanes, piso 3', v_zone, v_slot, private.tenant_today(p_tenant_id),
      jsonb_build_array(jsonb_build_object('product_id', v_refill, 'qty', 2)), 'mobile_payment', null, false);
    perform private.insert_order(p_tenant_id, 'web', '584140000012', 'Panadería La Espiga',
      'Calle 5 con avenida 2, local 4', v_zone, v_slot, private.tenant_today(p_tenant_id),
      jsonb_build_array(jsonb_build_object('product_id', v_refill, 'qty', 6)), 'cash_usd', 'Dejar en la puerta de atrás', false);
    if v_small is not null then
      perform private.insert_order(p_tenant_id, 'staff', '584140000014', 'Bodega Don Luis',
        'Sector La Pastora, calle Real', v_zone, v_slot, private.tenant_today(p_tenant_id),
        jsonb_build_array(jsonb_build_object('product_id', v_refill, 'qty', 3),
                          jsonb_build_object('product_id', v_small, 'qty', 4)), 'cash_ves', null, false);
    end if;
  exception when others then
    null;
  end;
end;
$$;

select private.demo_seed(tenant_id) from private.demo_access;
