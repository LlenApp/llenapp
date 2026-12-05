create function public.control_list_operator_actions(p_before bigint default null)
returns table (id bigint, operator_id uuid, action text, tenant_id uuid, attempted_at timestamptz, http_status integer)
language sql stable security definer set search_path = ''
as $$
  select a.id, a.operator_id, a.action, a.tenant_id, a.attempted_at, a.http_status
  from private.control_operator_actions a
  where p_before is null or a.id < p_before
  order by a.id desc
  limit 51;
$$;
revoke all on function public.control_list_operator_actions(bigint) from public, anon, authenticated;
grant execute on function public.control_list_operator_actions(bigint) to service_role;
