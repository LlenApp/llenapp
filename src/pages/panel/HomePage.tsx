import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, ChevronRight, ClipboardList, DollarSign, ExternalLink, Plus, ShoppingCart, Smartphone } from 'lucide-react'
import { KpiCard } from '@/components/KpiCard'
import { SetupChecklist } from '@/components/SetupChecklist'
import { useAuth, ROLE_LABELS } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { Button } from '@/components/ui/button'
import { formatDate, formatLiters, formatQty, formatRate, formatUsd, formatVes, isRateStale, todayInCaracas } from '@/lib/format'
import { portalUrl } from '@/lib/orders'
import { useCurrentRate, useDueReminders, useMaintenanceTasks, useProducts, useTanks } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { dueInfo } from '@/lib/quality'

/**
 * Plant Dashboard — Brand Manual v1.0:
 * - Tinta #14161A background, #1B1E24 cards, #2B2F37 borders, zero rainbow colors.
 * - Azul llenado (#2F7DFF) used strictly for primary action ("Vender en POS") and liquid levels ("Agua en planta").
 */
export function HomePage() {
  const { user, membership, hasModule } = useAuth()
  const tenantId = membership!.tenant_id
  const pos = hasModule('pos')
  const water = hasModule('water_inventory')
  const delivery = hasModule('delivery')
  const webOrders = hasModule('web_orders')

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
    enabled: delivery,
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('status')
        .eq('tenant_id', tenantId)
        .eq('delivery_date', todayInCaracas())
      if (error) throw error
      return {
        fresh: data.filter((o) => o.status === 'new').length,
        open: data.filter((o) => ['new', 'confirmed', 'dispatched'].includes(o.status)).length,
      }
    },
  })

  const toReview = useQuery({
    queryKey: ['payments-to-review', tenantId],
    enabled: delivery,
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
  const rawPct = cap(raw) ? (sum(raw) / cap(raw)) * 100 : 0

  const alerts: { text: string; to: string }[] = []
  if (rate.isSuccess && !rate.data) alerts.push({ text: 'No hay tasa cargada: no se puede vender.', to: '/panel/tasa' })
  if (rate.data && isRateStale(rate.data.rate_date))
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
        actions={
          <>
            {webOrders && (
              <Button asChild variant="outline" size="sm">
                <a href={portalUrl(membership!.tenant_slug)} target="_blank" rel="noreferrer">
                  <ExternalLink aria-hidden /> Portal de pedidos
                </a>
              </Button>
            )}
            {delivery && (
              <Button asChild variant="outline" size="sm">
                <Link to="/panel/pedidos">
                  <Plus aria-hidden /> Pedidos
                </Link>
              </Button>
            )}
            {pos && (
              <Button asChild size="sm">
                <Link to="/pos">
                  <ShoppingCart aria-hidden /> Vender en POS
                </Link>
              </Button>
            )}
          </>
        }
      />

      <SetupChecklist />

      {pos && (
        <section aria-label="Pulso del día" className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
          <KpiCard
            highlight
            className="col-span-2 md:col-span-1"
            label="Vendido hoy"
            loading={today.isPending}
            value={formatUsd(today.data?.usd ?? 0)}
            sub={`${formatVes(today.data?.ves ?? 0)} · ${today.data?.count ?? 0} venta(s)`}
            to="/panel/ventas"
          />
          <KpiCard
            label="Pedidos hoy"
            icon={ClipboardList}
            loading={ordersToday.isPending && delivery}
            value={String(ordersToday.data?.open ?? 0)}
            sub={ordersToday.data?.fresh ? `${ordersToday.data.fresh} por confirmar` : 'en curso'}
            to={delivery ? '/panel/pedidos' : undefined}
          />
          <KpiCard
            label="Tasa BCV"
            icon={DollarSign}
            loading={rate.isPending}
            value={rate.data ? formatRate(rate.data.rate_ves) : '—'}
            sub={rate.data ? (rate.data.source === 'manual' ? 'Fijada a mano' : `Del ${formatDate(rate.data.rate_date)}`) : 'Sin tasa'}
            to="/panel/tasa"
          />
          <KpiCard
            label="Pagos por revisar"
            icon={Smartphone}
            loading={pendingMobile.isPending}
            value={String((pendingMobile.data ?? 0) + (toReview.data ?? 0))}
            sub="referencias pendientes"
            to={(toReview.data ?? 0) > 0 ? '/panel/pedidos' : '/panel/pagos'}
            className="col-span-2 md:col-span-1"
          />
        </section>
      )}

      {alerts.length > 0 && (
        <section aria-label="Pendientes" className="mb-6 overflow-hidden rounded-lg border border-warning/30 bg-warning-muted">
          <ul className="divide-y divide-warning/15">
            {alerts.map((a, i) => (
              <li key={i}>
                <Link to={a.to} className="flex min-h-11 items-center gap-3 px-4 py-2.5 text-sm font-semibold text-warning hover:bg-warning/10">
                  <AlertTriangle className="size-4 shrink-0" aria-hidden />
                  <span className="flex-1">{a.text}</span>
                  <ChevronRight className="size-4" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Brand Manual Page 2 motif: Two filling levels (Agua filtrada & Agua cruda) in Azul llenado */}
      {water && (
        <section className="grid gap-4 md:grid-cols-2">
          <LiquidCard
            title="Agua filtrada"
            subtitle="Lista para llenado de botellones y hielo"
            level={sum(filtered)}
            capacity={cap(filtered)}
            pct={filteredPct}
            count={filtered.length}
          />
          <LiquidCard
            title="Agua cruda"
            subtitle="Reserva de cisterna antes de ósmosis"
            level={sum(raw)}
            capacity={cap(raw)}
            pct={rawPct}
            count={raw.length}
          />
        </section>
      )}
    </>
  )
}

function LiquidCard({
  title,
  subtitle,
  level,
  capacity,
  pct,
  count,
}: {
  title: string
  subtitle: string
  level: number
  capacity: number
  pct: number
  count: number
}) {
  const clamped = Math.max(0, Math.min(100, pct))
  return (
    <Link to="/panel/agua" className="flex items-center gap-4 rounded-lg border bg-card p-5 transition-colors hover:bg-secondary/60">
      {/* Vertical capsule tube echoing the LlenApp logo */}
      <div className="relative h-16 w-6 shrink-0 overflow-hidden rounded-full border-2 border-foreground/85 bg-background" aria-hidden>
        <div
          className="absolute inset-x-0 bottom-0 bg-primary transition-all"
          style={{ height: `${clamped}%` }}
        />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-extrabold tracking-tight">{title}</h2>
          <span className="text-xs font-semibold text-muted-foreground tabular-nums">
            {capacity > 0 ? `${Math.round(clamped)}%` : '0%'}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
        <div className="mt-2.5 h-2.5 overflow-hidden rounded-full border bg-background" aria-hidden>
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${clamped}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted-foreground tabular-nums">
          <span className="font-semibold text-foreground">{formatLiters(level)}</span> de {formatLiters(capacity)}
          {' · '}
          {count} tanque(s)
        </p>
      </div>
    </Link>
  )
}
