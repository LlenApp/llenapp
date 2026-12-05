-- Serialize all cash-shift mutations with the blind close.
--
-- A sale must hold the open shift row until its transaction commits. The close
-- operation already locks that same row before calculating expected amounts.
-- This gives the two operations a single serialization point:
--   sale first -> close waits and includes the sale;
--   close first -> sale waits, sees the closed status, and is rejected.

create or replace function private.require_open_shift(p_tenant_id uuid, p_register_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shift uuid;
begin
  if not private.module_enabled(p_tenant_id, 'cash') then
    return null;
  end if;
  if p_register_id is null then
    raise exception 'Elige la caja donde vas a cobrar' using errcode = 'check_violation';
  end if;

  select s.id into v_shift
  from public.cash_shifts s
  join public.cash_registers r on r.id = s.register_id
  where s.register_id = p_register_id and s.tenant_id = p_tenant_id
    and s.status = 'open' and r.is_active
  for update of s;

  if v_shift is null then
    raise exception 'No hay un turno de caja abierto. Abre el turno antes de vender.'
      using errcode = 'check_violation';
  end if;
  return v_shift;
end;
$$;

-- Cash movements also contribute to the blind-close expected balance.
-- Lock the shift before checking its status and inserting the movement.
create or replace function public.add_cash_movement(
  p_shift_id uuid,
  p_kind text,
  p_currency text,
  p_amount numeric,
  p_reason text,
  p_pos_token text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shift record;
  v_user uuid;
begin
  select * into v_shift
  from public.cash_shifts
  where id = p_shift_id
  for update;

  if v_shift.id is null then
    raise exception 'El turno no existe' using errcode = 'foreign_key_violation';
  end if;
  v_user := private.resolve_seller(v_shift.tenant_id, p_pos_token);

  if v_shift.status <> 'open' then
    raise exception 'El turno ya está cerrado' using errcode = 'check_violation';
  end if;
  if p_kind not in ('withdrawal', 'expense', 'deposit') or p_currency not in ('USD', 'VES') then
    raise exception 'Movimiento no válido' using errcode = 'check_violation';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000 then
    raise exception 'El monto debe ser mayor que cero' using errcode = 'check_violation';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'Escribe el motivo (por ejemplo "Pago cisterna")' using errcode = 'check_violation';
  end if;

  insert into public.cash_movements (tenant_id, shift_id, kind, currency, amount, reason, created_by)
  values (v_shift.tenant_id, p_shift_id, p_kind, p_currency, round(p_amount, 2), left(btrim(p_reason), 200), v_user);
end;
$$;
