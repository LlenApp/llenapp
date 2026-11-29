import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { ErrorText, Select } from '@/components/Field'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDateTime } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'

const TABLES: Record<string, string> = {
  sales: 'Ventas',
  orders: 'Pedidos',
  customers: 'Clientes',
  products: 'Productos',
  product_recipes: 'Recetas',
  tanks: 'Tanques',
  exchange_rates: 'Tasa',
  cash_shifts: 'Turnos de caja',
  cash_registers: 'Cajas',
  sale_payments: 'Pagos de ventas',
  order_payment_reports: 'Comprobantes de pedidos',
  delivery_zones: 'Zonas de entrega',
  delivery_slots: 'Turnos de entrega',
  message_templates: 'Mensajes de WhatsApp',
  maintenance_tasks: 'Tareas de mantenimiento',
  quality_checks: 'Controles de calidad',
  tenant_members: 'Personal',
  tenants: 'Empresa',
  tenant_modules: 'Módulos',
}

const ACTIONS: Record<string, string> = { INSERT: 'creó', UPDATE: 'cambió', DELETE: 'borró' }

// Technical fields that only add noise to the change list.
const HIDDEN = new Set(['id', 'tenant_id', 'created_at', 'updated_at', 'level_l', 'stock_qty'])

function changedFields(oldData: Record<string, unknown> | null, newData: Record<string, unknown> | null) {
  if (!oldData || !newData) return []
  return Object.keys(newData)
    .filter((k) => !HIDDEN.has(k) && JSON.stringify(oldData[k]) !== JSON.stringify(newData[k]))
    .map((k) => ({ field: k, from: oldData[k], to: newData[k] }))
}

const show = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v))

function describe(row: { table_name: string; action: string; new_data: unknown; old_data: unknown }) {
  const data = (row.new_data ?? row.old_data ?? {}) as Record<string, unknown>
  const name = data.name ?? data.product_name ?? (data.number ? `nota ${data.number}` : null)
  return name ? String(name) : ''
}

/** Read-only history of who changed what (filled by database triggers). */
export function AuditPage() {
  const { membership } = useAuth()
  const tenantId = membership!.tenant_id
  const [table, setTable] = useState('')

  const log = useQuery({
    queryKey: ['audit', tenantId, table],
    queryFn: async () => {
      const { data: tenantRow } = await supabase.from('tenants').select('settings').eq('id', tenantId).maybeSingle()
      const resetAt =
        tenantRow?.settings && typeof tenantRow.settings === 'object' && !Array.isArray(tenantRow.settings)
          ? (tenantRow.settings as Record<string, unknown>).audit_reset_at
          : null

      let q = supabase
        .from('audit_log')
        .select('id, table_name, record_id, action, old_data, new_data, actor_id, created_at')
        .eq('tenant_id', tenantId)
        .order('id', { ascending: false })
        .limit(100)
      if (typeof resetAt === 'string' && resetAt.length > 0) q = q.gte('created_at', resetAt)
      if (table) q = q.eq('table_name', table)
      const { data, error } = await q
      if (error) throw error

      const actors = [...new Set(data.map((r) => r.actor_id).filter(Boolean))] as string[]
      const { data: people } = actors.length
        ? await supabase.from('profiles').select('id, full_name').in('id', actors)
        : { data: [] as { id: string; full_name: string }[] }
      const names = new Map((people ?? []).map((p) => [p.id, p.full_name || 'Sin nombre']))
      return data.map((r) => ({ ...r, actor: r.actor_id ? (names.get(r.actor_id) ?? 'Usuario') : 'Sistema' }))
    },
  })

  return (
    <>
      <PageHeader title="Auditoría" description="Últimos 100 cambios. Nadie puede editar ni borrar este historial." />

      <div className="mb-4 max-w-xs">
        <Select aria-label="Filtrar" value={table} onChange={(e) => setTable(e.target.value)}>
          <option value="">Todo</option>
          {Object.entries(TABLES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </div>

      <ErrorText>{log.isError ? toSpanishError(log.error) : null}</ErrorText>

      <section className="rounded-2xl border border-border/80 bg-card overflow-hidden">
        <ul className="divide-y divide-border/50">
          {log.isPending &&
            Array.from({ length: 5 }, (_, i) => (
              <li key={i} className="px-5 py-3.5">
                <Skeleton className="h-5 w-3/4" />
              </li>
            ))}
          {log.data?.map((r) => {
            const changes = changedFields(r.old_data as Record<string, unknown> | null, r.new_data as Record<string, unknown> | null)
            return (
              <li key={r.id} className="px-4 py-3 text-sm">
                <p>
                  <span className="font-medium">{r.actor}</span> {ACTIONS[r.action] ?? r.action}{' '}
                  {(TABLES[r.table_name] ?? r.table_name).toLowerCase()}
                  {describe(r) ? `: ${describe(r)}` : ''}
                </p>
                <p className="text-xs text-muted-foreground">{formatDateTime(r.created_at)}</p>
                {changes.length > 0 && (
                  <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                    {changes.slice(0, 6).map((c) => (
                      <li key={c.field} className="truncate">
                        <span className="tabular-nums">{c.field}</span>: {show(c.from)} → <span className="text-foreground">{show(c.to)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
          {log.data?.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Sin cambios registrados.</li>}
        </ul>
      </section>
    </>
  )
}
