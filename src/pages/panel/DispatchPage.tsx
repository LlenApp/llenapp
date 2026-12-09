import { useState } from 'react'
import { Link } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, ClipboardList, MessageCircle, Plus, Truck } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { whatsAppHref } from '@/components/DeliveryNote'
import { ErrorText, Select } from '@/components/Field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatQty, formatTime, formatUsd, PAYMENT_LABELS, todayInCaracas } from '@/lib/format'
import {
  fillTemplate,
  formatPhone,
  ORDER_STATUS_LABELS,
  orderTemplateValues,
  orderTrackUrl,
  paymentStatusOf,
  useTemplates,
  type TemplateKey,
} from '@/lib/orders'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { StaffOrderDialog, useZonesSlots } from './StaffOrderDialog'
import { PaymentBadge } from '@/components/OrderBadges'
import { DriverBoard } from './DriverBoard'

export type OrderRow = {
  id: string
  number: number
  status: string
  channel: string
  contact_name: string
  phone: string
  address: string
  zone_id: string | null
  slot_id: string | null
  delivery_date: string
  payment_hint: string | null
  notes: string | null
  total_usd: number
  driver_id: string | null
  created_at: string
  bottles_delivered: number | null
  bottles_collected: number | null
  order_items: { product_name: string; qty: number }[]
  order_payment_reports: { status: string }[]
  sale_id: string | null
}

const COLUMNS = ['new', 'confirmed', 'dispatched', 'delivered'] as const
const TEMPLATE_FOR: Record<string, TemplateKey> = {
  new: 'order_received',
  confirmed: 'order_confirmed',
  dispatched: 'order_on_the_way',
}

/** People who can deliver (owner/admin or sellers with can_dispatch), with names. */
export function useDrivers(tenantId: string) {
  return useQuery({
    queryKey: ['drivers', tenantId],
    queryFn: async () => {
      const { data: members, error } = await supabase
        .from('tenant_members')
        .select('user_id, role, can_dispatch, is_active')
        .eq('tenant_id', tenantId)
        .eq('is_active', true)
      if (error) throw error
      const ids = members.filter((m) => m.role === 'owner' || m.role === 'admin' || (m.role === 'seller' && m.can_dispatch)).map((m) => m.user_id)
      const { data: people } = ids.length
        ? await supabase.from('profiles').select('id, full_name').in('id', ids)
        : { data: [] as { id: string; full_name: string }[] }
      return (people ?? []).map((p) => ({ id: p.id, name: p.full_name || 'Sin nombre' }))
    },
  })
}

export function useOrders(tenantId: string, date: string) {
  return useQuery({
    queryKey: ['orders', tenantId, date],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, number, status, channel, contact_name, phone, address, zone_id, slot_id, delivery_date, payment_hint, notes, total_usd, driver_id, sale_id, created_at, bottles_delivered, bottles_collected, order_items(product_name, qty, fulfillment), order_payment_reports(status)')
        .eq('order_items.fulfillment', 'delivery')
        .eq('tenant_id', tenantId)
        .eq('delivery_date', date)
        .order('number')
      if (error) throw error
      return data.map((o) => ({ ...o, total_usd: Number(o.total_usd), number: Number(o.number) })) as OrderRow[]
    },
  })
}

export function DispatchPage() {
  const { membership } = useAuth()
  const tenantId = membership!.tenant_id
  const queryClient = useQueryClient()
  const [date, setDate] = useState(todayInCaracas)
  const [slot, setSlot] = useState('')
  const [tab, setTab] = useState<(typeof COLUMNS)[number]>('new')
  const [creating, setCreating] = useState(false)
  const [cancelling, setCancelling] = useState<OrderRow | null>(null)
  const [view, setView] = useState<'status' | 'drivers'>(() => {
    try {
      return localStorage.getItem('dispatch-view') === 'drivers' ? 'drivers' : 'status'
    } catch {
      return 'status'
    }
  })
  const chooseView = (v: 'status' | 'drivers') => {
    setView(v)
    try {
      localStorage.setItem('dispatch-view', v)
    } catch {
      // preference only
    }
  }

  const orders = useOrders(tenantId, date)
  const zs = useZonesSlots(tenantId)
  const drivers = useDrivers(tenantId)
  const templates = useTemplates(tenantId)

  const move = useMutation({
    mutationFn: async (v: { id: string; status: 'confirmed' | 'dispatched'; driver?: string }) => {
      const { error } = await supabase.rpc('update_order', { p_order_id: v.id, p_status: v.status, p_driver_id: v.driver || undefined })
      if (error) throw error
    },
    // Dropping a card moves it at once; the server answer confirms or undoes it.
    onMutate: async (v) => {
      if (!v.driver) return
      const key = ['orders', tenantId, date]
      await queryClient.cancelQueries({ queryKey: key })
      const before = queryClient.getQueryData<OrderRow[]>(key)
      queryClient.setQueryData<OrderRow[]>(key, (list) =>
        list?.map((o) => (o.id === v.id ? { ...o, driver_id: v.driver!, status: o.status === 'new' ? 'confirmed' : o.status } : o)))
      return { before, key }
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before) queryClient.setQueryData(ctx.key, ctx.before)
    },
    onSettled: () => {
      for (const k of ['orders', 'orders-list']) queryClient.invalidateQueries({ queryKey: [k, tenantId] })
    },
  })

  const dispatchAll = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const id of ids) {
        const { error } = await supabase.rpc('update_order', { p_order_id: id, p_status: 'dispatched' })
        if (error) throw error
      }
    },
    onSettled: () => {
      for (const k of ['orders', 'orders-list']) queryClient.invalidateQueries({ queryKey: [k, tenantId] })
    },
  })

  const all = (orders.data ?? []).filter((o) => !slot || o.slot_id === slot)
  const cancelled = all.filter((o) => o.status === 'cancelled').length
  const zoneName = (id: string | null) => zs.data?.zones.find((z) => z.id === id)?.name ?? ''
  const slotName = (id: string | null) => zs.data?.slots.find((s) => s.id === id)?.name ?? ''
  const driverName = (id: string | null) => drivers.data?.find((d) => d.id === id)?.name ?? ''

  async function sendWhatsApp(o: OrderRow) {
    const key = TEMPLATE_FOR[o.status]
    const body = key ? templates.data?.[key] : undefined
    if (!body) return
    const { data: sig } = await supabase.rpc('get_order_signature', { p_order_id: o.id })
    const text = fillTemplate(
      body,
      orderTemplateValues({
        contact_name: o.contact_name,
        number: o.number,
        total_usd: o.total_usd,
        slot: slotName(o.slot_id),
        company: membership!.tenant_name,
        link: sig ? orderTrackUrl(o.id, sig as string) : '',
      }),
    )
    window.open(whatsAppHref(text, o.phone), '_blank', 'noopener')
  }

  const card = (o: OrderRow) => (
    <li key={o.id} className="rounded-2xl border border-border/80 bg-background/80 p-3.5 text-sm transition-colors hover:border-primary/40">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link to={`/panel/pedidos/${o.id}`} className="font-semibold underline-offset-2 hover:underline">
            <span className="font-mono text-xs text-muted-foreground">#{String(o.number).padStart(4, '0')}</span> {o.contact_name}
          </Link>
          <p className="text-xs text-muted-foreground">{[zoneName(o.zone_id), slotName(o.slot_id)].filter(Boolean).join(' · ')}</p>
          <p className="line-clamp-2 text-xs">{o.address}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="font-mono text-sm font-bold tabular-nums">{formatUsd(o.total_usd)}</span>
          {o.status !== 'cancelled' && o.status !== 'delivered' && paymentStatusOf(o.status, o.order_payment_reports, o.sale_id) !== 'unpaid' && (
            <PaymentBadge status={paymentStatusOf(o.status, o.order_payment_reports, o.sale_id)} />
          )}
        </div>
      </div>
      <p className="mt-1 text-xs">{o.order_items.map((i) => `${formatQty(i.qty)} ${i.product_name}`).join(', ')}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        <a href={`tel:+${o.phone}`} className="underline-offset-2 hover:underline">{formatPhone(o.phone)}</a>
        {o.payment_hint ? ` · paga con ${PAYMENT_LABELS[o.payment_hint]}` : ''}
        {o.channel === 'web' ? ' · web' : ''} · {formatTime(o.created_at)}
      </p>
      {o.notes && <p className="mt-1 text-xs">Nota: {o.notes}</p>}
      {o.status === 'delivered' && (
        <p className="mt-1 text-xs text-muted-foreground">
          Entregó {driverName(o.driver_id)} · botellones: dejó {o.bottles_delivered ?? 0}, recogió {o.bottles_collected ?? 0}
        </p>
      )}

      {o.status !== 'delivered' && o.status !== 'cancelled' && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {(o.status === 'new' || o.status === 'confirmed') && (
            <Select
              aria-label="Repartidor"
              className="h-8 w-full min-w-0 basis-full text-xs"
              value={o.driver_id ?? ''}
              onChange={(e) => move.mutate({ id: o.id, status: 'confirmed', driver: e.target.value })}
            >
              <option value="">{o.driver_id ? driverName(o.driver_id) : 'Asignar repartidor…'}</option>
              {drivers.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </Select>
          )}
          {o.status === 'new' && (
            <Button size="sm" onClick={() => move.mutate({ id: o.id, status: 'confirmed' })}>Confirmar</Button>
          )}
          {o.status === 'confirmed' && (
            <Button size="sm" disabled={!o.driver_id} onClick={() => move.mutate({ id: o.id, status: 'dispatched' })}>
              <Truck aria-hidden /> Despachar
            </Button>
          )}
          {o.status === 'dispatched' && <span className="text-xs text-muted-foreground">Con {driverName(o.driver_id)}</span>}
          <Button size="icon-sm" variant="ghost" aria-label="Avisar por WhatsApp" title="Avisar por WhatsApp" onClick={() => sendWhatsApp(o)}>
            <MessageCircle />
          </Button>
          <Button size="icon-sm" variant="ghost" aria-label="Cancelar pedido" title="Cancelar pedido" onClick={() => setCancelling(o)}>
            <Ban />
          </Button>
        </div>
      )}
    </li>
  )

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Despacho" description="Pedidos de la web y por teléfono. Se actualiza solo." />
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link to={`/panel/despacho/manifiesto?fecha=${date}${slot ? `&turno=${slot}` : ''}`}>
              <ClipboardList aria-hidden /> Manifiesto
            </Link>
          </Button>
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden /> Pedido
          </Button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        <Input type="date" aria-label="Día" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-9 w-auto" />
        <Select aria-label="Turno" value={slot} onChange={(e) => setSlot(e.target.value)} className="w-auto">
          <option value="">Todos los turnos</option>
          {zs.data?.slots.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        {cancelled > 0 && <Badge variant="outline" className="self-center">{cancelled} cancelados</Badge>}
        <div className="flex gap-1 rounded-md bg-input/60 p-1 sm:ml-auto" role="tablist" aria-label="Vista">
          {([['status', 'Por estado'], ['drivers', 'Asignar choferes']] as const).map(([v, label]) => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => chooseView(v)}
              className={cn('h-9 rounded-sm px-3.5 text-[13px]', view === v ? 'bg-card font-bold text-foreground shadow-e1' : 'font-semibold text-muted-foreground hover:text-foreground')}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <ErrorText>{move.isError ? toSpanishError(move.error) : dispatchAll.isError ? toSpanishError(dispatchAll.error) : orders.isError ? toSpanishError(orders.error) : view === 'drivers' && drivers.isError ? toSpanishError(drivers.error) : null}</ErrorText>

      {view === 'drivers' ? (
        orders.isPending || drivers.isPending ? <Skeleton className="h-64" /> : !orders.data || !drivers.data ? null : (
          <DriverBoard orders={all} drivers={drivers.data ?? []} zoneName={zoneName} slotName={slotName}
            busy={move.isPending || dispatchAll.isPending}
            onAssign={(id, driver) => move.mutate({ id, status: 'confirmed', driver })}
            onDispatchAll={(_driver, ids) => dispatchAll.mutate(ids)} />
        )
      ) : (<>
      {/* Phone: one column at a time */}
      <div className="mb-3 grid grid-cols-4 gap-1 rounded-md bg-input/60 p-1 lg:hidden" role="tablist">
        {COLUMNS.map((c) => (
          <button key={c} role="tab" aria-selected={tab === c} onClick={() => setTab(c)}
            className={cn('h-9 rounded-sm text-xs', tab === c ? 'bg-card font-bold text-foreground shadow-e1' : 'font-semibold text-muted-foreground hover:text-foreground')}>
            {ORDER_STATUS_LABELS[c]} <span className="tabular-nums">{all.filter((o) => o.status === c).length}</span>
          </button>
        ))}
      </div>

      {orders.isPending ? (
        <Skeleton className="h-64" />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((c) => {
            const list = all.filter((o) => o.status === c)
            return (
              <section key={c} className={cn('rounded-lg border bg-card p-2', tab !== c && 'hidden lg:block')}>
                <h2 className="mb-2 flex items-center justify-between px-1 text-base font-bold">
                  {ORDER_STATUS_LABELS[c]}
                  <span className="text-xs text-muted-foreground">{list.length}</span>
                </h2>
                <ul className="space-y-2">
                  {list.map(card)}
                  {list.length === 0 && <li className="px-1 py-4 text-center text-xs text-muted-foreground">Nada aquí.</li>}
                </ul>
              </section>
            )
          })}
        </div>
      )}
      </>)}

      {creating && <StaffOrderDialog tenantId={tenantId} onClose={() => setCreating(false)} />}
      {cancelling && <CancelDialog order={cancelling} tenantId={tenantId} onClose={() => setCancelling(null)} />}
    </>
  )
}

export function CancelDialog({ order, tenantId, onClose }: { order: Pick<OrderRow, 'id' | 'number' | 'contact_name' | 'total_usd'>; tenantId: string; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [reason, setReason] = useState('')
  const cancel = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('cancel_order', { p_order_id: order.id, p_reason: reason })
      if (error) throw error
    },
    onSuccess: () => {
      for (const key of ['orders', 'orders-list']) queryClient.invalidateQueries({ queryKey: [key, tenantId] })
      queryClient.invalidateQueries({ queryKey: ['order-detail', order.id] })
      onClose()
    },
  })
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancelar pedido #{String(order.number).padStart(4, '0')}</DialogTitle>
          <DialogDescription>{order.contact_name} · {formatUsd(order.total_usd)}</DialogDescription>
        </DialogHeader>
        <Input placeholder="Motivo (por ejemplo: el cliente no contestó)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} autoFocus />
        <ErrorText>{cancel.isError ? toSpanishError(cancel.error) : null}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Volver</Button>
          <Button variant="destructive" disabled={reason.trim().length < 3 || cancel.isPending} onClick={() => cancel.mutate()}>
            Cancelar pedido
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
