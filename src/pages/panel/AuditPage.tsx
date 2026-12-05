import { useState } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { ErrorText, Field, Select } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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

  const [from, setFrom] = useState('')
  const [until, setUntil] = useState('')
  const [recordId, setRecordId] = useState('')
  const invalidRange = Boolean(from && until && from > until)

  const log = useInfiniteQuery({
    queryKey: ['audit', tenantId, table, from, until, recordId.trim()],
    enabled: !invalidRange,
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.next,
    queryFn: async ({ pageParam }) => {
      const { data: tenantRow, error: tenantError } = await supabase.from('tenants').select('settings').eq('id', tenantId).maybeSingle()
      if (tenantError) throw tenantError
      if (!tenantRow) throw new Error('No se pudo cargar la configuración de auditoría.')
      const resetAt =
        tenantRow?.settings && typeof tenantRow.settings === 'object' && !Array.isArray(tenantRow.settings)
          ? (tenantRow.settings as Record<string, unknown>).audit_reset_at
          : null

      let q = supabase
        .from('audit_log')
        .select('id, table_name, record_id, action, old_data, new_data, actor_id, created_at')
        .eq('tenant_id', tenantId)
        .order('id', { ascending: false })
        .limit(51)
      if (typeof resetAt === 'string' && resetAt.length > 0) q = q.gte('created_at', resetAt)
      if (table) q = q.eq('table_name', table)
      if (from) q = q.gte('created_at', `${from}T00:00:00-04:00`)
      if (until) q = q.lt('created_at', new Date(Date.parse(`${until}T00:00:00-04:00`) + 86_400_000).toISOString())
      if (recordId.trim()) q = q.eq('record_id', recordId.trim())
      if (pageParam !== null) q = q.lt('id', pageParam)
      const { data, error } = await q
      if (error) throw error

      const rows = data.slice(0, 50)
      const actors = [...new Set(rows.map((r) => r.actor_id).filter(Boolean))] as string[]
      const { data: people } = actors.length
        ? await supabase.from('profiles').select('id, full_name').in('id', actors)
        : { data: [] as { id: string; full_name: string }[] }
      const names = new Map((people ?? []).map((p) => [p.id, p.full_name || 'Sin nombre']))
      return {
        rows: rows.map((r) => ({ ...r, actor: r.actor_id ? (names.get(r.actor_id) ?? 'Usuario') : 'Sistema' })),
        next: data.length > rows.length ? rows.at(-1)?.id : undefined,
      }
    },
  })

  const rows = log.data?.pages.flatMap((page) => page.rows) ?? []

  return (
    <>
      <PageHeader title="Auditoría" description="Consulta los cambios registrados por fecha, módulo o identificador." />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field id="audit-table" label="Módulo">
        <Select id="audit-table" value={table} onChange={(e) => setTable(e.target.value)}>
          <option value="">Todo</option>
          {Object.entries(TABLES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
        </Field>
        <Field id="audit-from" label="Desde">
          <Input id="audit-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field id="audit-until" label="Hasta">
          <Input id="audit-until" type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
        </Field>
        <Field id="audit-record" label="Identificador del registro">
          <Input id="audit-record" type="search" value={recordId} onChange={(e) => setRecordId(e.target.value)} />
        </Field>
      </div>

      <ErrorText>{invalidRange ? 'La fecha final debe ser igual o posterior a la inicial.' : log.isError ? toSpanishError(log.error) : null}</ErrorText>

      <section className="rounded-2xl border border-border/80 bg-card overflow-hidden">
        <ul className="divide-y divide-border/50">
          {!invalidRange && log.isPending &&
            Array.from({ length: 5 }, (_, i) => (
              <li key={i} className="px-5 py-3.5">
                <Skeleton className="h-5 w-3/4" />
              </li>
            ))}
          {rows.map((r) => {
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
          {log.isSuccess && rows.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Sin cambios registrados.</li>}
        </ul>
        {log.hasNextPage && (
          <div className="border-t p-4">
            <Button variant="outline" disabled={log.isFetchingNextPage} onClick={() => void log.fetchNextPage()}>
              {log.isFetchingNextPage ? 'Cargando…' : 'Cargar cambios anteriores'}
            </Button>
          </div>
        )}
      </section>
    </>
  )
}
