-- Serialize absolute stock adjustments for each product.
--
-- The previous implementation read stock_qty without a row lock, calculated
-- a delta, then delegated to move_stock(). Two concurrent absolute adjustments
-- could therefore apply deltas calculated from the same stale quantity.
-- Lock and read the product first; move_stock() re-locks the same row in this
-- transaction and writes the movement atomically.

create or replace function public.adjust_stock(p_product_id uuid, p_qty numeric, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product record;
begin
  select * into v_product
  from public.products
  where id = p_product_id
  for update;

  if v_product.id is null
     or not private.has_role(v_product.tenant_id, array['owner', 'admin']::public.app_role[]) then
    raise exception 'Solo el dueño o un administrador puede ajustar existencias'
      using errcode = 'insufficient_privilege';
  end if;
  if v_product.stock_mode <> 'units' then
    raise exception 'Este producto no lleva existencias' using errcode = 'check_violation';
  end if;
  if p_qty is null or p_qty < 0 or p_qty > 1000000 then
    raise exception 'La cantidad no es válida' using errcode = 'check_violation';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'Escribe el motivo del ajuste' using errcode = 'check_violation';
  end if;
  if p_qty = v_product.stock_qty then
    return;
  end if;

  perform private.move_stock(v_product.tenant_id, p_product_id, p_qty - v_product.stock_qty,
    'adjustment', null, null, left(btrim(p_reason), 200));
end;
$$;
