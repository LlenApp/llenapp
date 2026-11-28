-- =====================================================================
-- Native RLS DELETE policies for unused master records (products,
-- customers, tanks, cash registers, maintenance tasks, staff members).
-- Foreign keys with ON DELETE RESTRICT (and history guards in USING)
-- protect historical records automatically while allowing clean deletion
-- of unused or test entries through standard RLS.
-- =====================================================================

grant delete on
  public.products,
  public.customers,
  public.tanks,
  public.cash_registers,
  public.maintenance_tasks,
  public.tenant_members
to authenticated;

create policy products_delete on public.products
  for delete to authenticated
  using (
    (select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
    and (select private.module_enabled(tenant_id, 'pos'))
  );

create policy customers_delete on public.customers
  for delete to authenticated
  using (
    (select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
    and (select private.module_enabled(tenant_id, 'customers'))
    and not exists (
      select 1 from public.sales s
      where s.tenant_id = customers.tenant_id and s.customer_phone = customers.phone
    )
  );

create policy tanks_delete on public.tanks
  for delete to authenticated
  using (
    (select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
    and (select private.module_enabled(tenant_id, 'water_inventory'))
  );

create policy cash_registers_delete on public.cash_registers
  for delete to authenticated
  using (
    (select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
    and (select private.module_enabled(tenant_id, 'cash'))
    and not exists (
      select 1 from public.cash_shifts cs
      where cs.register_id = cash_registers.id and cs.status = 'open'
    )
  );

create policy maintenance_tasks_delete on public.maintenance_tasks
  for delete to authenticated
  using (
    (select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
    and (select private.module_enabled(tenant_id, 'quality'))
    and not exists (
      select 1 from public.maintenance_logs ml
      where ml.task_id = maintenance_tasks.id
    )
  );

create policy tenant_members_delete on public.tenant_members
  for delete to authenticated
  using (
    user_id <> (select auth.uid())
    and (select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
    and (role <> 'owner' or (select private.has_role(tenant_id, array['owner']::public.app_role[])))
  );
