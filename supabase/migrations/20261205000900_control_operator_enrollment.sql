create function public.control_can_enroll_totp()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from private.control_operators where user_id = auth.uid()
  );
$$;

revoke all on function public.control_can_enroll_totp() from public, anon;
grant execute on function public.control_can_enroll_totp() to authenticated;
