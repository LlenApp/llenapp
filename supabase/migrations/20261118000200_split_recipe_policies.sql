-- product_recipes had a FOR ALL write policy that also applied to SELECT,
-- overlapping with product_recipes_select (Supabase advisor:
-- multiple_permissive_policies). Split it into explicit write policies.
drop policy product_recipes_write on public.product_recipes;

create policy product_recipes_insert on public.product_recipes
  for insert to authenticated
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
              and (select private.module_enabled(tenant_id, 'water_inventory')));

create policy product_recipes_update on public.product_recipes
  for update to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
         and (select private.module_enabled(tenant_id, 'water_inventory')))
  with check ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
              and (select private.module_enabled(tenant_id, 'water_inventory')));

create policy product_recipes_delete on public.product_recipes
  for delete to authenticated
  using ((select private.has_role(tenant_id, array['owner', 'admin']::public.app_role[]))
         and (select private.module_enabled(tenant_id, 'water_inventory')));
