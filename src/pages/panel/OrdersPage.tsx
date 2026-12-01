import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft, Ban, Check, Copy, Download, ExternalLink, FileText, Link2, MessageCircle, Phone, Plus, Receipt, Trash2, Truck, Vault, X,
} from 'lucide-react'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { whatsAppHref } from '@/components/DeliveryNote'
import { DeliverOrderDialog } from '@/components/DeliverOrderDialog'
import { PaymentBadge, StatusBadge } from '@/components/OrderBadges'
import { ErrorText, Select } from '@/components/Field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { downloadCsv } from '@/lib/csv'
import { formatDate, formatDateTime, formatQty, formatUsd, formatVes, PAYMENT_LABELS, round2 } from '@/lib/format'
import {
  acceptedPayments,
  fillTemplate,
  formatPhone,
  orderTemplateValues,
  orderTrackUrl,
  paymentStatusOf,
  useTemplates,
  type PaymentReport,
  type TemplateKey,
} from '@/lib/orders'
import { useCurrentRate } from '@/lib/queries'
import { smartDeleteCancelledOrder } from '@/lib/smart-delete'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { useRegister, useShift } from '@/pages/pos/ShiftControls'
import { CancelDialog, useDrivers } from './DispatchPage'
import { StaffOrderDialog } from './StaffOrderDialog'

const pad = (n: number) => String(n).padStart(4, '0')

const TEMPLATE_FOR: Record<string, TemplateKey> = {
  new: 'order_received',
  confirmed: 'order_confirmed',
  dispatched: 'order_on_the_way',
}

// ---------------------------------------------------------------------
// List
// ---------------------------------------------------------------------
type Tab = 'active' | 'review' | 'delivered' | 'cancelled'
const TABS: { key: Tab; label: string }[] = [
  { key: 'active', label: 'En curso' },
  { key: 'review', label: 'Pago por revisar' },
  { key: 'delivered', label: 'Entregados' },
  { key: 'cancelled', label: 'Cancelados' },
]

function useOrdersList(tenantId: string) {
  return useQuery({
    queryKey: ['orders-list', tenantId],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, number, status, channel, contact_name, phone, delivery_date, total_usd, created_at, payment_hint, zone:delivery_zones(name), slot:delivery_slots(name), order_payment_reports(status)')
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false })
        .limit(400)
      if (error) throw error
      return data.map((o) => ({
        ...o,
        number: Number(o.number),
        total_usd: Number(o.total_usd),
        payment: paymentStatusOf(o.status, o.order_payment_reports),
      }))
    },
  })
}

/** All orders (web and phone): who paid, who still has to pay, proofs to review. */
export function OrdersPage() {
  const { membership } = useAuth()
  const tenantId = membership!.tenant_id
  const [tab, setTab] = useState<Tab>('active')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const orders = useOrdersList(tenantId)
  const queryClient = useQueryClient()
  const removeOrder = useMutation({
    mutationFn: (id: string) => smartDeleteCancelledOrder(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders-list', tenantId] })
      queryClient.invalidateQueries({ queryKey: ['orders', tenantId] })
    },
  })

  const all = orders.data ?? []
  const open = (s: string) => s === 'new' || s === 'confirmed' || s === 'dispatched'
  const inTab = (o: (typeof all)[number]) =>
    tab === 'active' ? open(o.status)
      : tab === 'review' ? o.payment === 'reported'
        : o.status === tab
  const counts = Object.fromEntries(TABS.map((t) => [t.key, all.filter((o) =>
    t.key === 'active' ? open(o.status) : t.key === 'review' ? o.payment === 'reported' : o.status === t.key).length]))

  const q = search.trim().toLowerCase()
  const digits = q.replace(/\D/g, '')
  const list = all.filter((o) => {
    if (q) {
      return o.contact_name.toLowerCase().includes(q)
        || (digits.length >= 3 && (o.phone.includes(digits) || formatPhone(o.phone).replace(/\D/g, '').includes(digits)))
        || (digits.length > 0 && digits.length < 5 && String(o.number) === String(Number(digits)))
    }
    return inTab(o)
  })

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Pedidos" description="Cada pedido con su pago: quién pagó, quién falta y los comprobantes que envían los clientes." />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={list.length === 0}
            title="Descargar pedidos para Excel"
            onClick={() =>
              downloadCsv(
                `pedidos_${new Date().toISOString().slice(0, 10)}`,
                ['Pedido N°', 'Fecha entrega', 'Cliente', 'Teléfono', 'Zona', 'Turno', 'Estado', 'Pago', 'Total USD'],
                list.map((o) => [
                  pad(o.number),
                  o.delivery_date,
                  o.contact_name,
                  formatPhone(o.phone),
                  o.zone?.name ?? '',
                  o.slot?.name ?? '',
                  o.status,
                  o.payment,
                  o.total_usd,
                ]),
              )
            }
          >
            <Download aria-hidden /> CSV
          </Button>
          <Button asChild variant="outline" size="sm"><Link to="/panel/despacho"><Truck aria-hidden /> Despacho</Link></Button>
          <Button size="sm" onClick={() => setCreating(true)}><Plus aria-hidden /> Pedido</Button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex max-w-full gap-1 overflow-x-auto [scrollbar-width:none] rounded-full border border-border bg-card p-1" role="tablist">
          {TABS.map((t) => (
            <button key={t.key} role="tab" aria-selected={!q && tab === t.key} onClick={() => { setTab(t.key); setSearch('') }}
              className={cn('h-8 shrink-0 rounded-full px-3.5 text-xs transition-colors', !q && tab === t.key ? 'bg-primary font-bold text-primary-foreground' : 'font-semibold text-muted-foreground hover:text-foreground')}>
              {t.label} <span className={cn('ml-0.5 font-mono text-[11px]', !q && tab === t.key ? 'opacity-85' : t.key === 'review' && counts.review > 0 ? 'text-warning' : 'text-muted-foreground')}>{counts[t.key]}</span>
            </button>
          ))}
        </div>
        <Input className="h-9 w-full rounded-full sm:w-64" placeholder="Buscar nombre, teléfono o número" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <ErrorText>
        {orders.isError ? toSpanishError(orders.error) : removeOrder.isError ? toSpanishError(removeOrder.error) : null}
      </ErrorText>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card">
        <ul className="divide-y divide-border/70">
          {orders.isPending && <li className="space-y-2 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></li>}
          {list.map((o) => (
            <li key={o.id} className="flex items-center transition-colors hover:bg-secondary/40">
              <Link to={`/panel/pedidos/${o.id}`} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">
                    <span className="font-mono text-xs text-muted-foreground">#{pad(o.number)}</span> {o.contact_name}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {formatDate(o.delivery_date)}{o.slot ? ` · ${o.slot.name}` : ''}{o.zone ? ` · ${o.zone.name}` : ''}
                    {o.channel === 'web' ? ' · web' : ''}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1 sm:hidden">
                    <StatusBadge status={o.status} />
                    {o.status !== 'cancelled' && <PaymentBadge status={o.payment} />}
                  </div>
                </div>
                <div className="hidden gap-1.5 sm:flex">
                  <StatusBadge status={o.status} />
                  {o.status !== 'cancelled' && <PaymentBadge status={o.payment} />}
                </div>
                <span className="w-20 text-right font-mono text-sm font-semibold tabular-nums">{formatUsd(o.total_usd)}</span>
              </Link>
              {o.status === 'cancelled' && (
                <div className="pr-3">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    className="text-muted-foreground hover:text-destructive"
                    disabled={removeOrder.isPending}
                    aria-label={`Eliminar pedido #${pad(o.number)}`}
                    title="Eliminar pedido cancelado"
                    onClick={() => {
                      if (window.confirm(`¿Eliminar definitivamente el pedido cancelado #${pad(o.number)} de ${o.contact_name}?`)) {
                        removeOrder.mutate(o.id)
                      }
                    }}
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </Button>
                </div>
              )}
            </li>
          ))}
          {orders.data && list.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-muted-foreground">
              {q ? 'Sin resultados.' : tab === 'review' ? 'No hay pagos por revisar.' : 'Nada aquí.'}
            </li>
          )}
        </ul>
      </section>

      {creating && <StaffOrderDialog tenantId={tenantId} onClose={() => setCreating(false)} />}
    </>
  )
}

// ---------------------------------------------------------------------
// Detail
// ---------------------------------------------------------------------
function useOrderDetail(orderId: string) {
  return useQuery({
    queryKey: ['order-detail', orderId],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, tenant_id, number, status, channel, customer_id, contact_name, phone, address, notes, payment_hint, delivery_date, total_usd, driver_id, sale_id, created_at, confirmed_at, dispatched_at, delivered_at, cancelled_at, cancel_reason, bottles_delivered, bottles_collected, zone:delivery_zones(name), slot:delivery_slots(name), order_items(id, product_name, qty, unit_price_usd), order_payment_reports(id, method, amount, currency, reference, proof_path, status, review_note, created_at)')
        .eq('id', orderId)
        .maybeSingle()
      if (error) throw error
      if (!data) return null
      return {
        ...data,
        number: Number(data.number),
        total_usd: Number(data.total_usd),
        order_items: [...data.order_items].sort((a, b) => a.id - b.id).map((i) => ({ ...i, qty: Number(i.qty), unit_price_usd: Number(i.unit_price_usd) })),
        order_payment_reports: [...data.order_payment_reports]
          .map((r) => ({ ...r, amount: Number(r.amount) }) as PaymentReport)
          .sort((a, b) => b.created_at.localeCompare(a.created_at)),
      }
    },
  })
}

export function OrderDetailPage() {
  const { orderId = '' } = useParams()
  const { membership, hasModule } = useAuth()
  const tenantId = membership!.tenant_id
  const queryClient = useQueryClient()
  const order = useOrderDetail(orderId)
  const drivers = useDrivers(tenantId)
  const templates = useTemplates(tenantId)
  const rate = useCurrentRate(tenantId)
  const cashOn = hasModule('cash')
  const { registers, register, choose } = useRegister(tenantId, cashOn)
  const shift = useShift(tenantId, cashOn ? register?.id : undefined)
  const [charging, setCharging] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [copied, setCopied] = useState(false)

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['order-detail', orderId] })
    for (const key of ['orders', 'orders-list']) queryClient.invalidateQueries({ queryKey: [key, tenantId] })
  }

  const move = useMutation({
    mutationFn: async (v: { status: 'confirmed' | 'dispatched'; driver?: string }) => {
      const { error } = await supabase.rpc('update_order', { p_order_id: orderId, p_status: v.status, p_driver_id: v.driver || undefined })
      if (error) throw error
    },
    onSettled: refresh,
  })

  if (order.isPending) return <Skeleton className="h-96" />
  if (order.isError) return <ErrorText>{toSpanishError(order.error)}</ErrorText>
  const o = order.data
  if (!o) {
    return (
      <div className="py-10 text-center">
        <p className="text-sm text-muted-foreground">Este pedido no existe.</p>
        <Button asChild variant="link"><Link to="/panel/pedidos">Volver a pedidos</Link></Button>
      </div>
    )
  }

  const payment = paymentStatusOf(o.status, o.order_payment_reports)
  const isOpen = o.status === 'new' || o.status === 'confirmed' || o.status === 'dispatched'
  const driverName = (id: string | null) => drivers.data?.find((d) => d.id === id)?.name ?? ''
  const totalVes = rate.data ? round2(o.total_usd * rate.data.rate_ves) : null
  const canCharge = !cashOn || !!shift.data

  async function trackLink() {
    const { data: sig } = await supabase.rpc('get_order_signature', { p_order_id: orderId })
    return sig ? orderTrackUrl(orderId, sig as string) : ''
  }

  async function sendWhatsApp() {
    const key = TEMPLATE_FOR[o!.status]
    const body = (key && templates.data?.[key]) || 'Hola {nombre}, sobre tu pedido N° {numero} ({total}): {enlace}'
    const text = fillTemplate(body, orderTemplateValues({
      contact_name: o!.contact_name, number: o!.number, total_usd: o!.total_usd,
      slot: o!.slot?.name, company: membership!.tenant_name, link: await trackLink(),
    }))
    window.open(whatsAppHref(text, o!.phone), '_blank', 'noopener')
  }

  async function copyLink() {
    const link = await trackLink()
    if (!link) return
    await navigator.clipboard.writeText(link)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const timeline = [
    { label: 'Pedido recibido', at: o.created_at },
    { label: 'Confirmado', at: o.confirmed_at },
    { label: o.driver_id && o.dispatched_at ? `Salió con ${driverName(o.driver_id)}` : 'Salió a entregar', at: o.dispatched_at },
    { label: 'Entregado y cobrado', at: o.delivered_at },
    ...(o.cancelled_at ? [{ label: `Cancelado${o.cancel_reason ? `: ${o.cancel_reason}` : ''}`, at: o.cancelled_at }] : []),
  ]

  return (
    <>
      <Link to="/panel/pedidos" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Pedidos
      </Link>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl leading-8 font-extrabold tracking-tight md:text-[28px] md:leading-9">Pedido <span className="tabular-nums">#{pad(o.number)}</span></h1>
          <p className="text-sm text-muted-foreground">
            Para el {formatDate(o.delivery_date)}{o.slot ? ` · turno ${o.slot.name.toLowerCase()}` : ''}{o.channel === 'web' ? ' · hecho en la web' : ' · tomado por teléfono'}
          </p>
        </div>
        <div className="flex gap-1">
          <StatusBadge status={o.status} />
          {o.status !== 'cancelled' && <PaymentBadge status={payment} />}
        </div>
      </div>

      <ErrorText>{move.isError ? toSpanishError(move.error) : null}</ErrorText>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          {/* Customer */}
          <section className="rounded-lg border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-xs font-bold tracking-[0.06em] uppercase text-muted-foreground">Cliente</h2>
                {hasModule('customers') ? (
                  <Link to={`/panel/clientes/${o.customer_id}`} className="font-medium underline-offset-2 hover:underline">{o.contact_name}</Link>
                ) : (
                  <p className="font-medium">{o.contact_name}</p>
                )}
                <p className="text-sm">{formatPhone(o.phone)}</p>
                <p className="mt-1 text-sm">{o.address}{o.zone ? ` · ${o.zone.name}` : ''}</p>
                {o.notes && <p className="mt-1 text-sm text-muted-foreground">Nota: {o.notes}</p>}
                {o.payment_hint && <p className="mt-1 text-xs text-muted-foreground">Dijo que paga con {PAYMENT_LABELS[o.payment_hint]}</p>}
              </div>
              <div className="flex gap-1">
                <Button asChild variant="outline" size="icon"><a href={`tel:+${o.phone}`} aria-label="Llamar"><Phone /></a></Button>
                <Button variant="outline" size="icon" aria-label="Escribir por WhatsApp" onClick={sendWhatsApp}><MessageCircle /></Button>
              </div>
            </div>
          </section>

          {/* Items */}
          <section className="rounded-lg border bg-card">
            <ul className="divide-y text-sm">
              {o.order_items.map((i) => (
                <li key={i.id} className="flex justify-between px-4 py-2.5">
                  <span>{formatQty(i.qty)} × {i.product_name}</span>
                  <span className="tabular-nums">{formatUsd(round2(i.qty * i.unit_price_usd))}</span>
                </li>
              ))}
            </ul>
            <div className="flex items-baseline justify-between border-t px-4 py-3">
              <span className="font-medium">Total</span>
              <span className="text-right">
                <span className="block text-lg font-semibold">{formatUsd(o.total_usd)}</span>
                {totalVes !== null && o.status !== 'delivered' && <span className="block text-xs text-muted-foreground">{formatVes(totalVes)} a la tasa de hoy</span>}
              </span>
            </div>
          </section>

          {/* Payments */}
          <PaymentReports orderId={o.id} tenantId={tenantId} reports={o.order_payment_reports} onChanged={refresh} />
        </div>

        <div className="space-y-4">
          {/* Actions */}
          {isOpen && (
            <section className="space-y-3 rounded-lg border bg-card p-4">
              <h2 className="text-base font-bold">Qué hacer</h2>
              {o.status !== 'dispatched' && (
                <Select aria-label="Repartidor" value={o.driver_id ?? ''}
                  onChange={(e) => e.target.value && move.mutate({ status: 'confirmed', driver: e.target.value })}>
                  <option value="">{o.driver_id ? driverName(o.driver_id) : 'Asignar repartidor…'}</option>
                  {drivers.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              )}
              {o.status === 'new' && (
                <Button className="w-full" variant="outline" disabled={move.isPending} onClick={() => move.mutate({ status: 'confirmed' })}>
                  <Check aria-hidden /> Confirmar pedido
                </Button>
              )}
              {o.status === 'confirmed' && (
                <Button className="w-full" variant="outline" disabled={!o.driver_id || move.isPending} onClick={() => move.mutate({ status: 'dispatched' })}>
                  <Truck aria-hidden /> Despachar
                </Button>
              )}
              {o.status === 'dispatched' && <p className="text-sm text-muted-foreground">En camino con {driverName(o.driver_id) || 'el repartidor'}.</p>}

              {cashOn && registers.length > 1 && (
                <Select aria-label="Caja" value={register?.id ?? ''} onChange={(e) => choose(e.target.value)}>
                  {registers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </Select>
              )}
              <Button className="w-full" disabled={!canCharge || !rate.data} onClick={() => setCharging(true)}>
                <Receipt aria-hidden /> {payment === 'paid' ? 'Entregar (ya pagó)' : 'Cobrar y entregar'}
              </Button>
              {!canCharge && (
                <div className="space-y-2 rounded-md border bg-background/60 p-2.5 text-xs text-muted-foreground">
                  <p>
                    Para cobrar aquí abre primero un turno en {register?.name ?? 'una caja activa'}.
                  </p>
                  <Button asChild variant="outline" size="sm" className="w-full">
                    <Link to="/panel/caja">
                      <Vault aria-hidden /> Abrir turno en Caja
                    </Link>
                  </Button>
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" size="sm" onClick={copyLink}>
                  {copied ? <Check aria-hidden /> : <Link2 aria-hidden />} {copied ? 'Copiado' : 'Enlace'}
                </Button>
                <Button variant="outline" size="sm" onClick={() => setCancelling(true)}><Ban aria-hidden /> Cancelar</Button>
              </div>
            </section>
          )}

          {o.status === 'delivered' && (
            <section className="space-y-2 rounded-lg border bg-card p-4 text-sm">
              <h2 className="font-semibold">Entregado</h2>
              <p className="text-muted-foreground">
                {driverName(o.driver_id) ? `Por ${driverName(o.driver_id)} · ` : ''}botellones: dejó {o.bottles_delivered ?? 0}, recogió {o.bottles_collected ?? 0}
              </p>
              {o.sale_id && hasModule('pos') && (
                <Button asChild variant="outline" className="w-full">
                  <Link to={`/panel/ventas/${o.sale_id}`}><FileText aria-hidden /> Ver venta y nota de entrega</Link>
                </Button>
              )}
            </section>
          )}

          {/* Timeline */}
          <section className="rounded-lg border bg-card p-4">
            <h2 className="mb-3 text-base font-bold">Historial</h2>
            <ol className="space-y-2.5">
              {timeline.map((t) => (
                <li key={t.label} className="flex gap-3 text-sm">
                  <span className={cn('mt-1.5 size-2 shrink-0 rounded-full', t.at ? 'bg-primary' : 'border')} aria-hidden />
                  <span className={cn('min-w-0 flex-1', !t.at && 'text-muted-foreground')}>{t.label}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{t.at ? formatDateTime(t.at) : '—'}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>

      {charging && rate.data && (
        <DeliverOrderDialog
          order={o}
          rate={rate.data.rate_ves}
          registerId={cashOn ? register?.id ?? null : null}
          tenantId={tenantId}
          accepted={acceptedPayments(o.order_payment_reports)}
          onClose={() => setCharging(false)}
        />
      )}
      {cancelling && <CancelDialog order={o} tenantId={tenantId} onClose={() => setCancelling(false)} />}
    </>
  )
}

// ---------------------------------------------------------------------
// Payment reports: proof viewer + accept / reject
// ---------------------------------------------------------------------
function PaymentReports({ orderId, tenantId, reports, onChanged }: { orderId: string; tenantId: string; reports: PaymentReport[]; onChanged: () => void }) {
  const queryClient = useQueryClient()
  const [viewing, setViewing] = useState<PaymentReport | null>(null)
  const [rejecting, setRejecting] = useState<PaymentReport | null>(null)

  const accept = useMutation({
    mutationFn: async (id: number) => {
      const { error } = await supabase.rpc('review_payment_report', { p_report_id: id, p_accept: true })
      if (error) throw error
    },
    onSettled: () => {
      onChanged()
      queryClient.invalidateQueries({ queryKey: ['payments-to-review', tenantId] })
    },
  })

  return (
    <section className="rounded-lg border bg-card">
      <h2 className="border-b px-4 py-3 text-base font-bold">Pagos enviados por el cliente</h2>
      {reports.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">
          Todavía no envió ningún pago. Si paga al recibir, se cobra al entregar.
        </p>
      ) : (
        <ul className="divide-y">
          {reports.map((r) => (
            <li key={r.id} className="space-y-2 px-4 py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="text-sm">
                  <p className="font-medium">
                    {PAYMENT_LABELS[r.method] ?? r.method} · <span className="tabular-nums">{r.currency === 'USD' ? formatUsd(r.amount) : formatVes(r.amount)}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {r.reference ? <>Ref. <span className="font-mono">{r.reference}</span> · </> : 'Sin referencia · '}
                    {formatDateTime(r.created_at)}
                  </p>
                  {r.review_note && <p className="text-xs">Nota: {r.review_note}</p>}
                </div>
                <Badge variant={r.status === 'accepted' ? 'success' : r.status === 'pending' ? 'warning' : 'outline'}>
                  {r.status === 'accepted' ? 'Aceptado' : r.status === 'pending' ? 'Por revisar' : 'Rechazado'}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-2">
                {r.proof_path && (
                  <Button size="sm" variant="outline" onClick={() => setViewing(r)}><FileText aria-hidden /> Ver comprobante</Button>
                )}
                {r.status === 'pending' && (
                  <>
                    <Button size="sm" disabled={accept.isPending} onClick={() => accept.mutate(r.id)}><Check aria-hidden /> Sí llegó</Button>
                    <Button size="sm" variant="ghost" onClick={() => setRejecting(r)}><X aria-hidden /> No llegó</Button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {accept.isError && <div className="px-4 pb-3"><ErrorText>{toSpanishError(accept.error)}</ErrorText></div>}
      {reports.some((r) => r.status === 'pending') && (
        <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
          Revisa en tu banco que el pago llegó antes de aceptarlo. Al aceptarlo, la venta queda verificada al entregar.
        </p>
      )}
      {viewing && <ProofDialog report={viewing} orderId={orderId} onClose={() => setViewing(null)} />}
      {rejecting && <RejectDialog report={rejecting} onClose={() => setRejecting(null)} onDone={onChanged} />}
    </section>
  )
}

function ProofDialog({ report, onClose }: { report: PaymentReport; orderId: string; onClose: () => void }) {
  const url = useQuery({
    queryKey: ['proof-url', report.proof_path],
    staleTime: 4 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from('payment-proofs').createSignedUrl(report.proof_path!, 300)
      if (error) throw error
      return data.signedUrl
    },
  })
  const isPdf = report.proof_path?.endsWith('.pdf')
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Comprobante</DialogTitle>
          <DialogDescription>
            {PAYMENT_LABELS[report.method] ?? report.method} · {report.currency === 'USD' ? formatUsd(report.amount) : formatVes(report.amount)}
            {report.reference ? ` · ref. ${report.reference}` : ''}
          </DialogDescription>
        </DialogHeader>
        {url.isPending && <Skeleton className="h-80" />}
        <ErrorText>{url.isError ? 'No se pudo abrir el comprobante. Intenta de nuevo.' : null}</ErrorText>
        {url.data && (isPdf ? (
          <Button asChild variant="outline"><a href={url.data} target="_blank" rel="noreferrer"><ExternalLink aria-hidden /> Abrir PDF</a></Button>
        ) : (
          <a href={url.data} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-md border">
            <img src={url.data} alt="Comprobante de pago enviado por el cliente" className="max-h-[65svh] w-full object-contain" />
          </a>
        ))}
        {report.reference && (
          <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => navigator.clipboard.writeText(report.reference!)}>
            <Copy aria-hidden /> Copiar referencia
          </Button>
        )}
      </DialogContent>
    </Dialog>
  )
}

function RejectDialog({ report, onClose, onDone }: { report: PaymentReport; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('')
  const reject = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('review_payment_report', { p_report_id: report.id, p_accept: false, p_note: note.trim() })
      if (error) throw error
    },
    onSuccess: () => {
      onDone()
      onClose()
    },
  })
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>El pago no llegó</DialogTitle>
          <DialogDescription>El pedido vuelve a "Sin pagar" y se cobra al entregar. Avísale al cliente por WhatsApp.</DialogDescription>
        </DialogHeader>
        <Input placeholder="Motivo (por ejemplo: no aparece en el banco)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} autoFocus />
        <ErrorText>{reject.isError ? toSpanishError(reject.error) : null}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Volver</Button>
          <Button variant="destructive" disabled={reject.isPending} onClick={() => reject.mutate()}>Marcar como no recibido</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
