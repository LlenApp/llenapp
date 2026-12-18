import { Link } from 'react-router'
import { AlertTriangle, ChevronRight, ClipboardList, DollarSign, Package, Smartphone } from 'lucide-react'
import { KpiCard } from '@/components/KpiCard'
import { SetupChecklist } from '@/components/SetupChecklist'
import { Button } from '@/components/ui/button'
import { formatDate, formatLiters, formatQty, formatRate, formatUsd, formatVes } from '@/lib/format'
import { actionPaths, type HomeDocument, type HomeSection } from './homeSdui'

const weekday = new Intl.DateTimeFormat('es-VE', { weekday: 'long', timeZone: 'America/Caracas' })
const shortWeekday = new Intl.DateTimeFormat('es-VE', { weekday: 'short', timeZone: 'America/Caracas' })

function KpiGrid({ section, pending }: { section: HomeSection<'kpi_grid'>; pending?: HomeSection<'pending_orders'> }) {
  const { rate } = section
  return (
    <section aria-label="Pulso del día" className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 2xl:gap-6">
      <KpiCard highlight className="col-span-2 md:col-span-1" label="Vendido hoy" value={formatUsd(section.usd)}
        sub={formatVes(section.ves) + ' · ' + section.count + ' venta(s)'} to={actionPaths[section.salesActionId]} />
      {pending && <KpiCard label="Pedidos hoy" icon={ClipboardList} value={String(pending.open)}
        sub={pending.fresh ? pending.fresh + ' por confirmar' : 'en curso'} to={actionPaths[pending.actionId]} />}
      <KpiCard label="Tasa BCV" icon={DollarSign} value={rate ? formatRate(rate.rate_ves) : '—'}
        sub={rate ? rate.source === 'manual' ? 'Fijada a mano' : 'Del ' + formatDate(rate.rate_date) : 'Sin tasa'}
        to={actionPaths[section.rateActionId]} />
      <KpiCard label="Pagos POS por revisar" icon={Smartphone} value={String(section.pendingMobile)}
        sub="referencias pendientes" to={actionPaths[section.paymentsActionId]} className="col-span-2 md:col-span-1" />
    </section>
  )
}

function NoticeList({ items }: { items: HomeSection<'notice'>['items'] }) {
  if (!items.length) return null
  return (
    <section aria-label="Pendientes" className="mb-6 overflow-hidden rounded-lg border border-warning/30 bg-warning-muted">
      <ul className="divide-y divide-warning/15">
        {items.map(({ text, actionId }, index) => (
          <li key={actionId + '-' + index}>
            <Link to={actionPaths[actionId]} className="flex min-h-11 items-center gap-3 px-4 py-2.5 text-sm font-semibold text-warning hover:bg-warning/10">
              <AlertTriangle className="size-4 shrink-0" aria-hidden />
              <span className="flex-1">{text}</span>
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Inventory({ items, actionId }: HomeSection<'inventory'>) {
  return (
    <div className="rounded-2xl border border-border/80 bg-card p-5 xl:col-span-5 2xl:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-lg font-extrabold"><Package className="size-5" aria-hidden /> Inventario de productos</h2>
        <Button size="sm" variant="outline" asChild><Link to={actionPaths[actionId]}>Ver inventario</Link></Button>
      </div>
      {items.length ? <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-2">
        {items.map((item) => (
          <li key={item.id} className="flex justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
            <span>{item.name}</span>
            <span className="text-right font-mono tabular-nums">{formatQty(item.stock_qty)} {item.unit_label}</span>
          </li>
        ))}
      </ul> : <p className="mt-3 text-sm text-muted-foreground">Todavía no hay productos con control por unidades.</p>}
    </div>
  )
}

function WaterLevels({ levels, actionId }: HomeSection<'water_levels'>) {
  const empty = { level: 0, capacity: 0, count: 0 }
  const filtered = levels.filtered ?? empty
  const raw = levels.raw ?? empty
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:col-span-12 2xl:gap-6">
      <LiquidCard {...filtered} to={actionPaths[actionId]} title="Agua filtrada" subtitle="Lista para llenado de botellones y hielo"
        pct={filtered.capacity > 0 ? filtered.level / filtered.capacity * 100 : 0} />
      <LiquidCard {...raw} to={actionPaths[actionId]} title="Agua cruda" subtitle="Reserva de cisterna antes de ósmosis"
        pct={raw.capacity > 0 ? raw.level / raw.capacity * 100 : 0} />
    </div>
  )
}

function PendingOrders({ section, hasKpis, notices }: {
  section: HomeSection<'pending_orders'>
  hasKpis: boolean
  notices: HomeSection<'notice'>['items']
}) {
  const items = [...notices]
  if (section.review) items.push({ text: section.review + ' pedido(s) con pago por revisar.', actionId: section.reviewActionId })
  if (section.fresh) items.push({ text: section.fresh + ' pedido(s) nuevos por confirmar.', actionId: section.actionId })
  return (
    <>
      {!hasKpis && <KpiCard label="Pedidos hoy" icon={ClipboardList} value={String(section.open)} to={actionPaths[section.actionId]} />}
      <NoticeList items={items} />
    </>
  )
}

const registry = { setup: SetupChecklist, kpi_grid: KpiGrid, notice: NoticeList,
  pending_orders: PendingOrders, weekly_chart: WeeklyChart, inventory: Inventory, water_levels: WaterLevels }

export function SDUIRenderer({ document }: { document: HomeDocument }) {
  const pending = document.sections.find((item) => item.type === 'pending_orders')
  const hasKpis = document.sections.some((item) => item.type === 'kpi_grid')
  const notices = document.sections.find((item) => item.type === 'notice')?.items ?? []

  return (
    <div data-sdui-revision={document.revision}>
      {document.sections.map((item) => {
        switch (item.type) {
          case 'setup': return <registry.setup key={item.type} status={item.steps} water={item.steps.tanks !== undefined} webOrders={item.steps.payments !== undefined} />
          case 'kpi_grid': return <registry.kpi_grid key={item.type} section={item} pending={pending} />
          default: return null
        }
      })}
      {pending
        ? <registry.pending_orders section={pending} hasKpis={hasKpis} notices={notices} />
        : <registry.notice items={notices} />}
      <section className="grid gap-4 xl:grid-cols-12 2xl:gap-6">
        {document.sections.map((item) => {
          switch (item.type) {
            case 'weekly_chart': return <registry.weekly_chart key={item.type} points={item.points} />
            case 'inventory': return <registry.inventory key={item.type} {...item} />
            case 'water_levels': return <registry.water_levels key={item.type} {...item} />
            default: return null
          }
        })}
      </section>
    </div>
  )
}

function WeeklyChart({ points }: { points: HomeSection<'weekly_chart'>['points'] }) {
  return (

  <div className="rounded-2xl border border-border/80 bg-card p-5 xl:col-span-7 2xl:p-7">
    <div className="flex items-center justify-between gap-2">
      <div>
        <p className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">Total del período</p>
        <h2 className="mt-0.5 font-display text-lg font-extrabold tracking-tight">Ventas últimos 7 días</h2>
      </div>
      <span className="font-mono text-xs font-semibold text-primary-text tabular-nums">
        {formatUsd(points.reduce((sum, point) => sum + point.usd, 0))}
      </span>
    </div>
    <div className="mt-5 overflow-x-auto @container">
    <div className="grid h-36 min-w-[21rem] 2xl:h-52 grid-cols-7 gap-1.5">
      {(() => {
        const days = points
        const maxUsd = Math.max(1, ...days.map((d) => d.usd))
        return days.map((d) => {
          const pct = d.usd > 0 ? Math.max(12, Math.round((d.usd / maxUsd) * 100)) : 6
          const day = new Date(`${d.date}T12:00:00-04:00`)
          const label = weekday.format(day)
          const amount = formatUsd(d.usd)
          return (
            <div key={d.date} className="flex min-w-0 flex-col items-center gap-1.5" title={`${label} ${formatDate(d.date)} · ${amount}`}>
              <div className="relative w-full flex-1 pt-5">
                <div
                  className={d.usd > 0 ? 'absolute inset-x-0 bottom-0 rounded-t-md bg-primary transition-all' : 'absolute inset-x-0 bottom-0 rounded-t-md bg-border/80'}
                  style={{ height: `calc((100% - 1.25rem) * ${pct / 100})` }}
                >
                  <span className="absolute bottom-full mb-1 w-full text-center font-mono text-[10px] font-semibold tabular-nums">{amount}</span>
                </div>
              </div>
              <span className="hidden text-[11px] text-muted-foreground capitalize @min-[28rem]:block">{label}</span>
              <abbr title={label} className="text-[11px] text-muted-foreground capitalize no-underline @min-[28rem]:hidden">{shortWeekday.format(day)}</abbr>
            </div>
          )
        })
      })()}
    </div></div>
  </div>
  )
}

function LiquidCard({
  to,
  title,
  subtitle,
  level,
  capacity,
  pct,
  count,
}: {
  to: string
  title: string
  subtitle: string
  level: number
  capacity: number
  pct: number
  count: number
}) {
  const clamped = Math.max(0, Math.min(100, pct))
  return (
    <Link to={to} className="flex items-center gap-4 rounded-lg border bg-card p-5 transition-colors hover:bg-secondary/60">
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
