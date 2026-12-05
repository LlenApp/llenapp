create table private.control_operators (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

revoke all on private.control_operators from public, anon, authenticated, service_role;

create function public.control_operator_allowed(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.control_operators where user_id = p_user_id);
$$;

revoke all on function public.control_operator_allowed(uuid) from public, anon, authenticated;
grant execute on function public.control_operator_allowed(uuid) to service_role;
