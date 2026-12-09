-- Keep creation and the identity update in one transaction.
create function public.create_customer_with_document(
  p_tenant_id uuid, p_phone text, p_name text, p_document text,
  p_address text default null, p_zone_id uuid default null, p_notes text default null
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  v_customer uuid;
begin
  v_customer := public.create_customer(p_tenant_id, p_phone, p_name, p_address, p_zone_id, p_notes);
  if nullif(btrim(p_document), '') is not null then
    perform public.save_customer_document(v_customer, p_document);
  end if;
  return v_customer;
end;
$$;
revoke all on function public.create_customer_with_document(uuid, text, text, text, text, uuid, text) from public, anon;
grant execute on function public.create_customer_with_document(uuid, text, text, text, text, uuid, text) to authenticated;
