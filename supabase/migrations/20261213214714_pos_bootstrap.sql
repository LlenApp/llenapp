create function public.get_pos_bootstrap(p_tenant_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null
    or not private.has_role(p_tenant_id, array['owner', 'admin', 'seller', 'station']::public.app_role[])
    or not private.module_enabled(p_tenant_id, 'pos')
  then
    raise exception 'No tienes acceso al punto de venta' using errcode = 'insufficient_privilege';
  end if;

  return jsonb_build_object(
    'registers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'name', r.name,
        'shift', public.pos_current_shift(p_tenant_id, r.id)
      ) order by r.sort_order, r.name, r.id)
      from public.cash_registers r
      where r.tenant_id = p_tenant_id and r.is_active
    ), '[]'::jsonb),
    'rate', public.get_current_rate(p_tenant_id),
    'products', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.sort_order, p.name, p.id)
      from (
        select id, name, price_usd, delivery_price_usd, wholesale_price_usd,
          shortcut, stock_mode, stock_qty, unit_label, sort_order, is_active, web_enabled
        from public.products
        where tenant_id = p_tenant_id and is_active
      ) p
    ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.get_pos_bootstrap(uuid) from public, anon, authenticated;
grant execute on function public.get_pos_bootstrap(uuid) to authenticated;
