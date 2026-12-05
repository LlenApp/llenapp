create table private.control_operator_actions (
  id bigint generated always as identity primary key,
  operator_id uuid not null,
  action text not null check (action in (
    'set_module', 'set_license', 'create_tenant', 'add_owner', 'remove_member', 'reset_tenant', 'delete_tenant'
  )),
  tenant_id uuid,
  attempted_at timestamptz not null default now(),
  finished_at timestamptz,
  http_status integer check (http_status between 200 and 599)
);

revoke all on private.control_operator_actions from public, anon, authenticated, service_role;

create function public.control_begin_operator_action(p_operator_id uuid, p_action text, p_tenant_id uuid)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare v_id bigint;
begin
  if not public.control_operator_allowed(p_operator_id) then
    raise exception 'Operador de Control no autorizado' using errcode = 'insufficient_privilege';
  end if;
  insert into private.control_operator_actions (operator_id, action, tenant_id)
  values (p_operator_id, p_action, p_tenant_id) returning id into v_id;
  return v_id;
end;
$$;

create function public.control_finish_operator_action(p_event_id bigint, p_status integer)
returns void language sql security definer set search_path = ''
as $$
  update private.control_operator_actions
  set http_status = p_status, finished_at = now()
  where id = p_event_id and finished_at is null and p_status between 200 and 599;
$$;

revoke all on function public.control_begin_operator_action(uuid,text,uuid) from public, anon, authenticated;
revoke all on function public.control_finish_operator_action(bigint,integer) from public, anon, authenticated;
grant execute on function public.control_begin_operator_action(uuid,text,uuid) to service_role;
grant execute on function public.control_finish_operator_action(bigint,integer) to service_role;
