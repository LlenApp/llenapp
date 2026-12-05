-- One-time request nonces for the provider Control API.
-- The Edge Function runs on multiple instances, so replay protection must be
-- atomic and shared rather than kept in an instance-local Map.

create table private.control_request_nonces (
  nonce uuid primary key,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index control_request_nonces_expiry_idx
  on private.control_request_nonces (expires_at);

comment on table private.control_request_nonces is
  'Short-lived nonces consumed by the provider Control API to prevent replay of signed requests.';

create function public.control_consume_request_nonce(
  p_nonce uuid,
  p_expires_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted integer;
begin
  if p_nonce is null
     or p_expires_at is null
     or p_expires_at <= now()
     or p_expires_at > now() + interval '11 minutes' then
    return false;
  end if;

  -- Opportunistic cleanup keeps this short-lived table bounded.
  delete from private.control_request_nonces
  where expires_at <= now();

  insert into private.control_request_nonces (nonce, expires_at)
  values (p_nonce, p_expires_at)
  on conflict (nonce) do nothing;

  get diagnostics v_inserted = row_count;
  return v_inserted = 1;
end;
$$;

revoke all on table private.control_request_nonces from public, anon, authenticated, service_role;
revoke all on function public.control_consume_request_nonce(uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.control_consume_request_nonce(uuid, timestamptz)
  to service_role;
