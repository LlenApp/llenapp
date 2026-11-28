import { supabase } from './supabase'

function isMissingRpc(error: { code?: string; message?: string } | null) {
  if (!error) return false
  return error.code === 'PGRST202' || /could not find the function/i.test(error.message ?? '')
}

function isFkRestrict(error: { code?: string } | null) {
  return error?.code === '23503'
}

export async function smartDeleteProduct(productId: string): Promise<'deleted' | 'archived'> {
  const rpc = await supabase.rpc('delete_or_archive_product', { p_product_id: productId })
  if (!rpc.error) return (rpc.data as 'deleted' | 'archived') ?? 'deleted'
  if (!isMissingRpc(rpc.error)) throw rpc.error

  const del = await supabase.from('products').delete().eq('id', productId).select('id')
  if (!del.error && (del.data?.length ?? 0) > 0) return 'deleted'
  if (del.error && !isFkRestrict(del.error)) throw del.error

  const arch = await supabase
    .from('products')
    .update({ is_active: false, web_enabled: false, shortcut: null })
    .eq('id', productId)
  if (arch.error) throw arch.error
  return 'archived'
}

export async function smartDeleteCustomer(customer: {
  id: string
  name: string
  phone: string
  address: string | null
  zone_id: string | null
  notes: string | null
  reminder_days: number | null
  bottles_held: number
}): Promise<'deleted' | 'archived'> {
  const rpc = await supabase.rpc('delete_or_archive_customer', { p_customer_id: customer.id })
  if (!rpc.error) return (rpc.data as 'deleted' | 'archived') ?? 'deleted'
  if (!isMissingRpc(rpc.error)) throw rpc.error

  const del = await supabase.from('customers').delete().eq('id', customer.id).select('id')
  if (!del.error && (del.data?.length ?? 0) > 0) return 'deleted'
  if (del.error && !isFkRestrict(del.error)) throw del.error

  const arch = await supabase.rpc('update_customer', {
    p_customer_id: customer.id,
    p_name: customer.name,
    p_phone: customer.phone,
    p_address: customer.address,
    p_zone_id: customer.zone_id,
    p_notes: customer.notes,
    p_reminder_days: customer.reminder_days,
    p_bottles_held: customer.bottles_held,
    p_is_active: false,
  })
  if (arch.error) throw arch.error
  return 'archived'
}

export async function smartDeleteTank(tankId: string): Promise<'deleted' | 'archived'> {
  const rpc = await supabase.rpc('delete_or_archive_tank', { p_tank_id: tankId })
  if (!rpc.error) return (rpc.data as 'deleted' | 'archived') ?? 'deleted'
  if (!isMissingRpc(rpc.error)) throw rpc.error

  const del = await supabase.from('tanks').delete().eq('id', tankId).select('id')
  if (!del.error && (del.data?.length ?? 0) > 0) return 'deleted'
  if (del.error && !isFkRestrict(del.error)) throw del.error

  const arch = await supabase.from('tanks').update({ is_active: false }).eq('id', tankId)
  if (arch.error) throw arch.error
  return 'archived'
}

export async function smartDeleteRegister(registerId: string): Promise<'deleted' | 'archived'> {
  const rpc = await supabase.rpc('delete_or_archive_register', { p_register_id: registerId })
  if (!rpc.error) return (rpc.data as 'deleted' | 'archived') ?? 'deleted'
  if (!isMissingRpc(rpc.error)) throw rpc.error

  const openShift = await supabase
    .from('cash_shifts')
    .select('id')
    .eq('register_id', registerId)
    .eq('status', 'open')
    .maybeSingle()
  if (openShift.data) {
    throw new Error('Cierra primero el turno abierto de esta caja antes de desactivarla o eliminarla.')
  }

  const del = await supabase.from('cash_registers').delete().eq('id', registerId).select('id')
  if (!del.error && (del.data?.length ?? 0) > 0) return 'deleted'
  if (del.error && !isFkRestrict(del.error)) throw del.error

  const arch = await supabase.from('cash_registers').update({ is_active: false }).eq('id', registerId)
  if (arch.error) throw arch.error
  return 'archived'
}

export async function smartDeleteMaintenanceTask(taskId: string): Promise<'deleted' | 'archived'> {
  const rpc = await supabase.rpc('delete_or_archive_maintenance_task', { p_task_id: taskId })
  if (!rpc.error) return (rpc.data as 'deleted' | 'archived') ?? 'deleted'
  if (!isMissingRpc(rpc.error)) throw rpc.error

  const del = await supabase.from('maintenance_tasks').delete().eq('id', taskId).select('id')
  if (!del.error && (del.data?.length ?? 0) > 0) return 'deleted'
  if (del.error && !isFkRestrict(del.error)) throw del.error

  const arch = await supabase.from('maintenance_tasks').update({ is_active: false }).eq('id', taskId)
  if (arch.error) throw arch.error
  return 'archived'
}

export async function smartRemoveStaffMember(tenantId: string, userId: string): Promise<void> {
  const rpc = await supabase.rpc('remove_staff_member', { p_tenant_id: tenantId, p_user_id: userId })
  if (!rpc.error) return
  if (!isMissingRpc(rpc.error)) throw rpc.error

  const del = await supabase
    .from('tenant_members')
    .delete()
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .select('user_id')
  if (del.error) throw del.error
  if (!del.data?.length) throw new Error('No tienes permiso para quitar a esta persona.')
}

export async function smartVoidQualityCheck(tenantId: string, checkId: number): Promise<void> {
  const rpc = await supabase.rpc('delete_quality_check', { p_check_id: checkId })
  if (!rpc.error) return
  if (!isMissingRpc(rpc.error)) throw rpc.error

  const ins = await supabase
    .from('quality_check_voids')
    .insert({ tenant_id: tenantId, check_id: checkId })
  if (ins.error && ins.error.code !== '23505') throw ins.error
}

export async function smartDeleteCancelledOrder(orderId: string): Promise<void> {
  const del = await supabase.from('orders').delete().eq('id', orderId).select('id')
  if (del.error) throw del.error
  if (!del.data?.length) {
    throw new Error('Solo se pueden eliminar pedidos cancelados que no tengan una venta cobrada.')
  }
}
