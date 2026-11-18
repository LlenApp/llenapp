import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, ChevronRight } from 'lucide-react'
import { useAuth, ROLE_LABELS } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate, formatLiters, formatQty, formatRate, formatUsd, formatVes, todayInCaracas } from '@/lib/format'
import { useCurrentRate, useDueReminders, useMaintenanceTasks, useProducts, useTanks } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { dueInfo } from '@/lib/quality'

/** Owner dashboard, phone first: today's sales, rate, water and what needs attention. */
export function HomePage() {
  const { user, membership, hasModule } = useAuth()
  const tenantId = membership!.tenant_id
  const pos = hasModule('pos')
  const water = hasModule('water_inventory')

  const rate = useCurrentRate(pos ? tenantId : undefined)
  const tanks = useTanks(water ? tenantId : undefined)
  const products = useProducts(pos ? tenantId : undefined, false)

  const today = useQuery({
    queryKey: ['sales-today', tenantId],
    enabled: pos,
    refetchInterval: 60_000,
    queryFn: async () => {
      const start = new Date(`${todayInCaracas()}T00:00:00-04:00`).toISOString()
      const { data, error } = await supabase
        .from('sales')
        .select('total_usd, total_ves, status, stock_warning')
        .eq('tenant_id', tenantId)
        .gte('created_at', start)
      if (error) throw error
      const done = data.filter((s) => s.status === 'completed')
      return {
        count: done.length,
        usd: done.reduce((s, x) => s + Number(x.total_usd), 0),
        ves: done.reduce((s, x) => s + Number(x.total_ves), 0),
        warnings: done.filter((s) => s.stock_warning).length,
      }
    },
  })

  const pendingMobile = useQuery({
    queryKey: ['pending-mobile', tenantId],
    enabled: pos,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('sale_payments')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', tenantId)
        .eq('verification', 'pending')
      if (error) throw error
      return count ?? 0
    },
  })

  const ordersToday = useQuery({
    queryKey: ['orders-today-count', tenantId],
    enabled: hasModule('delivery'),
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('status')
        .eq('tenant_id', tenantId)
        .eq('delivery_date', todayInCaracas())
      if (error) throw error
      return { fresh: data.filter((o) => o.status === 'new').length, open: data.filter((o) => ['new', 'confirmed', 'dispatched'].includes(o.status)).length }
    },
  })

  const toReview = useQuery({
    queryKey: ['payments-to-review', tenantId],
    enabled: hasModule('delivery'),
    refetchInterval: 60_000,
    queryFn: async () => {
      const { count, error } = await supabase
        .from('order_payment_reports')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', tenantId)
        .eq('status', 'pending')
      if (error) throw error
      return count ?? 0
    },
  })

  const reminders = useDueReminders(tenantId, hasModule('customers'))
  const maintenance = useMaintenanceTasks(tenantId, hasModule('quality'))
  const overdue = (maintenance.data ?? []).filter((t) => t.is_active && dueInfo(t.last_done_at, t.every_days).overdue).length

  const filtered = (tanks.data ?? []).filter((t) => t.is_active && t.water_type === 'filtered')
  const raw = (tanks.data ?? []).filter((t) => t.is_active && t.water_type === 'raw')
  const sum = (list: typeof filtered) => list.reduce((s, t) => s + t.level_l, 0)
  const cap = (list: typeof filtered) => list.reduce((s, t) => s + t.capacity_l, 0)
  const filteredPct = cap(filtered) ? (sum(filtered) / cap(filtered)) * 100 : 0

  const alerts: { text: string; to: string }[] = []
  if (rate.isSuccess && !rate.data) alerts.push({ text: 'No hay tasa cargada: no se puede vender.', to: '/panel/tasa' })
  if (rate.data && rate.data.rate_date < todayInCaracas())
    alerts.push({ text: `La tasa es del ${formatDate(rate.data.rate_date)}. Revisa si hay una nueva.`, to: '/panel/tasa' })
  if (filtered.some((t) => t.level_l < 0)) alerts.push({ text: 'Hay tanques filtrados en negativo: mide y ajusta.', to: '/panel/agua' })
  else if (cap(filtered) > 0 && filteredPct < 20) alerts.push({ text: 'Queda poca agua filtrada.', to: '/panel/agua' })
  for (const p of products.data ?? []) {
    if (p.is_active && p.stock_mode === 'units' && p.stock_qty <= 0) {
      alerts.push({ text: `Sin existencia: ${p.name} (${formatQty(p.stock_qty)}).`, to: '/panel/productos' })
    }
  }
  if (toReview.data) alerts.push({ text: `${toReview.data} pago(s) de clientes por revisar.`, to: '/panel/pedidos' })
  if (ordersToday.data?.fresh) alerts.push({ text: `${ordersToday.data.fresh} pedido(s) nuevos por confirmar.`, to: '/panel/pedidos' })
  if (reminders.data?.length) alerts.push({ text: `${reminders.data.length} cliente(s) para recordarles la recompra.`, to: '/panel/clientes?ver=hoy' })
  if (overdue) alerts.push({ text: `${overdue} tarea(s) de mantenimiento vencidas o sin registrar.`, to: '/panel/calidad' })
  if (today.data?.warnings) alerts.push({ text: `${today.data.warnings} venta(s) de hoy sin inventario suficiente.`, to: '/panel/ventas' })

  const firstName = user?.full_name?.split(' ')[0]

  return (
    <>
      <PageHeader
        title={firstName ? `Hola, ${firstName}` : 'Inicio'}
        description={`${membership!.tenant_name} · ${ROLE_LABELS[membership!.role]}`}
      />

      {pos && (
        <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
          <Tile label="Ventas de hoy" loading={today.isPending} value={String(today.data?.count ?? 0)} to="/panel/ventas" />
          <Tile label="Vendido ($)" loading={today.isPending} value={formatUsd(today.data?.usd ?? 0)} sub={formatVes(today.data?.ves ?? 0)} to="/panel/ventas" />
          <Tile
            label="Tasa"
            loading={rate.isPending}
            value={rate.data ? formatRate(rate.data.rate_ves) : '—'}
            sub={rate.data ? (rate.data.source === 'manual' ? 'Manual' : 'BCV') : 'Sin tasa'}
            to="/panel/tasa"
          />
          <Tile
            label="Pago móvil por verificar"
            loading={pendingMobile.isPending}
            value={String(pendingMobile.data ?? 0)}
            to="/panel/pagos"
          />
        </div>
      )}

      {alerts.length > 0 && (
        <section className="mb-4 rounded-lg border border-warning/30 bg-warning-muted">
          <ul className="divide-y divide-warning/20">
            {alerts.map((a, i) => (
              <li key={i}>
                <Link to={a.to} className="flex items-center gap-2 px-4 py-2.5 text-sm text-warning">
                  <AlertTriangle className="size-4 shrink-0" aria-hidden />
                  <span className="flex-1">{a.text}</span>
                  <ChevronRight className="size-4" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {water && (
        <Link to="/panel/agua" className="block rounded-lg border bg-card p-4 hover:bg-secondary/50">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold">Agua filtrada</h2>
            <span className="font-mono text-sm">
              {formatLiters(sum(filtered))} <span className="text-muted-foreground">/ {formatLiters(cap(filtered))}</span>
            </span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, filteredPct))}%` }} />
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Cruda: <span className="font-mono">{formatLiters(sum(raw))}</span> de <span className="font-mono">{formatLiters(cap(raw))}</span>
          </p>
        </Link>
      )}
    </>
  )
}

function Tile({ label, value, sub, to, loading }: { label: string; value: string; sub?: string; to?: string; loading?: boolean }) {
  const body = (
    <>
      <p className="text-xs text-muted-foreground">{label}</p>
      {loading ? <Skeleton className="mt-1 h-6 w-20" /> : <p className="mt-0.5 truncate font-mono text-lg font-semibold">{value}</p>}
      {sub && <p className="truncate font-mono text-xs text-muted-foreground">{sub}</p>}
    </>
  )
  return to ? (
    <Link to={to} className="rounded-lg border bg-card px-3 py-3 hover:bg-secondary/50">
      {body}
    </Link>
  ) : (
    <div className="rounded-lg border bg-card px-3 py-3">{body}</div>
  )
}
