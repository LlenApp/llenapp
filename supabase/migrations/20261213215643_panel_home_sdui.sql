create function public.get_panel_home_sdui(p_tenant_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'America/Caracas')::date;
  v_pos boolean;
  v_delivery boolean;
  v_water boolean;
  v_rate jsonb;
  v_chart jsonb;
  v_sale record;
  v_orders record;
  v_pending bigint;
  v_product_ready boolean;
  v_inventory jsonb;
  v_levels jsonb;
  v_filtered record;
  v_reminders bigint;
  v_maintenance bigint;
  v_notices jsonb := '[]'::jsonb;
  v_sections jsonb := '[]'::jsonb;
  v_setup jsonb := '{}'::jsonb;
  v_payments jsonb;
begin
  if auth.uid() is null
    or not private.has_role(p_tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'No tienes acceso al inicio de esta planta' using errcode = 'insufficient_privilege';
  end if;

  v_pos := private.module_enabled(p_tenant_id, 'pos');
  v_delivery := private.module_enabled(p_tenant_id, 'delivery');
  v_water := private.module_enabled(p_tenant_id, 'water_inventory');

  if v_delivery then
    select count(*) filter (where status = 'new') fresh,
      count(*) filter (where status in ('new','confirmed','dispatched')) open
    into v_orders from public.orders where tenant_id=p_tenant_id and delivery_date=v_day;
    select count(*) into v_pending from public.orders o
    where o.tenant_id=p_tenant_id and o.sale_id is null and o.status <> 'delivered'
      and exists(select 1 from public.order_payment_reports r where r.tenant_id=p_tenant_id and r.order_id=o.id and r.status='pending')
      and not exists(select 1 from public.order_payment_reports r where r.tenant_id=p_tenant_id and r.order_id=o.id and r.status='accepted');
    v_sections := v_sections || jsonb_build_array(jsonb_build_object(
      'type','pending_orders','fresh',v_orders.fresh,'open',v_orders.open,'review',v_pending,
      'actionId','orders','reviewActionId','review_orders'));
    v_setup := v_setup || jsonb_build_object('delivery',
      exists(select 1 from public.delivery_zones where tenant_id=p_tenant_id and is_active)
      and exists(select 1 from public.delivery_slots where tenant_id=p_tenant_id and is_active));
  end if;

  if v_pos then
    v_rate := public.get_current_rate(p_tenant_id);
    with days as (
      select (created_at at time zone 'America/Caracas')::date as sales_day,
        sum(total_usd) usd, sum(total_ves) ves, count(*) sales_count,
        count(*) filter (where stock_warning) warnings
      from public.sales
      where tenant_id=p_tenant_id and status='completed'
        and created_at >= ((v_day-6)::timestamp at time zone 'America/Caracas')
        and created_at < ((v_day+1)::timestamp at time zone 'America/Caracas')
      group by 1
    )
    select jsonb_agg(jsonb_build_object('date', v_day-series.back, 'usd', coalesce(days.usd,0))
        order by series.back desc) chart,
      coalesce(max(days.usd) filter(where series.back=0),0) usd,
      coalesce(max(days.ves) filter(where series.back=0),0) ves,
      coalesce(max(days.sales_count) filter(where series.back=0),0) sales_count,
      coalesce(max(days.warnings) filter(where series.back=0),0) warnings
    into v_sale
    from generate_series(0,6) series(back) left join days on days.sales_day=v_day-series.back;
    v_chart := v_sale.chart;
    v_sections := jsonb_build_array(jsonb_build_object('type','kpi_grid',
      'usd',v_sale.usd,'ves',v_sale.ves,'count',v_sale.sales_count,'rate',v_rate,
      'pendingMobile',(select count(*) from public.sale_payments where tenant_id=p_tenant_id and verification='pending'),
      'salesActionId','sales','rateActionId','rate','paymentsActionId','payments'))
      || v_sections || jsonb_build_array(jsonb_build_object('type','weekly_chart','points',v_chart));
    if v_rate is null then
      v_notices := v_notices || jsonb_build_array(jsonb_build_object('text','No hay tasa cargada: no se puede vender.','actionId','rate'));
    elsif (v_rate->>'rate_date')::date < v_day - (case extract(isodow from v_day) when 6 then 1 when 7 then 2 else 0 end) then
      v_notices := v_notices || jsonb_build_array(jsonb_build_object('text','La tasa del día sigue pendiente. Revisa si hay una nueva.','actionId','rate'));
    end if;
    if v_sale.warnings > 0 then
      v_notices := v_notices || jsonb_build_array(jsonb_build_object('text',format('%s venta(s) de hoy sin inventario suficiente.',v_sale.warnings),'actionId','sales'));
    end if;
    select coalesce(jsonb_agg(to_jsonb(p) order by p.stock_qty,p.name,p.id),'[]')
    into v_inventory from (
      select id,name,stock_qty,unit_label from public.products
      where tenant_id=p_tenant_id and is_active and stock_mode='units'
      order by stock_qty,name,id limit 6
    ) p;
    v_sections := v_sections || jsonb_build_array(jsonb_build_object('type','inventory','items',v_inventory,'actionId','products'));
    select coalesce(bool_or(not v_water or exists(select 1 from public.product_recipes r where r.product_id=p.id and r.tenant_id=p_tenant_id)),false)
    into v_product_ready from public.products p where p.tenant_id=p_tenant_id and p.is_active;
    v_setup := v_setup || jsonb_build_object('rate',v_rate is not null,'products',v_product_ready);
    v_notices := v_notices || coalesce((
      select jsonb_agg(jsonb_build_object('text',format('Sin existencia: %s (%s).',p.name,p.stock_qty),'actionId','products'))
      from (select name,stock_qty from public.products where tenant_id=p_tenant_id and is_active and stock_mode='units' and stock_qty<=0 order by stock_qty,name limit 20) p
    ),'[]');
  end if;

  if v_water then
    select coalesce(jsonb_object_agg(q.water_type,to_jsonb(q)-'water_type'),'{}')
    into v_levels from (
      select water_type, sum(level_l) level, sum(capacity_l) capacity, count(*) count
      from public.tanks where tenant_id=p_tenant_id and is_active and water_type in ('filtered','raw')
      group by water_type
    ) q;
    v_sections := v_sections || jsonb_build_array(jsonb_build_object('type','water_levels','levels',v_levels,'actionId','water'));
    v_setup := v_setup || jsonb_build_object('tanks',v_levels ? 'filtered');
    select bool_or(level_l<0) negative, sum(level_l) level, sum(capacity_l) capacity
    into v_filtered from public.tanks where tenant_id=p_tenant_id and is_active and water_type='filtered';
    if v_filtered.negative or (v_filtered.capacity>0 and v_filtered.level < v_filtered.capacity*0.2) then
      v_notices := v_notices || jsonb_build_array(jsonb_build_object('text',case when v_filtered.negative then 'Hay tanques filtrados en negativo: mide y ajusta.' else 'Queda poca agua filtrada.' end,'actionId','water'));
    end if;
  end if;

  if private.module_enabled(p_tenant_id,'customers') then
    v_reminders := jsonb_array_length(public.get_due_reminders(p_tenant_id));
    if v_reminders>0 then
      v_notices := v_notices || jsonb_build_array(jsonb_build_object('text',format('%s cliente(s) para recordarles la recompra.',v_reminders),'actionId','reminders'));
    end if;
  end if;
  if private.module_enabled(p_tenant_id,'quality') then
    select count(*) into v_maintenance from public.maintenance_tasks
    where tenant_id=p_tenant_id and is_active and (last_done_at is null or last_done_at + every_days*interval '24 hours' <= now());
    if v_maintenance>0 then
      v_notices := v_notices || jsonb_build_array(jsonb_build_object('text',format('%s tarea(s) de mantenimiento vencidas o sin registrar.',v_maintenance),'actionId','quality'));
    end if;
  end if;
  if private.module_enabled(p_tenant_id,'cash') then
    v_setup := v_setup || jsonb_build_object('cash',exists(select 1 from public.cash_registers where tenant_id=p_tenant_id and is_active));
  end if;
  if private.module_enabled(p_tenant_id,'web_orders') then
    select settings->'payments' into v_payments from public.tenants where id=p_tenant_id;
    v_setup := v_setup || jsonb_build_object('payments',
      coalesce((nullif(v_payments->>'mobile_bank','') is not null
        and nullif(v_payments->>'mobile_phone','') is not null
        and nullif(v_payments->>'mobile_id','') is not null)
        or nullif(v_payments->>'binance','') is not null,false));
  end if;
  if jsonb_array_length(v_notices)>0 then
    v_sections := v_sections || jsonb_build_array(jsonb_build_object('type','notice','items',v_notices));
  end if;
  v_sections := jsonb_build_array(jsonb_build_object('type','setup','steps',v_setup)) || v_sections;
  return jsonb_build_object('schemaVersion',1,'revision',md5(v_sections::text),'sections',v_sections);
end;
$$;

revoke all on function public.get_panel_home_sdui(uuid) from public, anon, authenticated;
grant execute on function public.get_panel_home_sdui(uuid) to authenticated;
