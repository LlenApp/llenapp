import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { LayoutDashboard, LogOut, MapPin, MessageCircle, Phone, ShoppingCart, Truck } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorText } from '@/components/Field'
import { Logo } from '@/components/Logo'
import { whatsAppHref } from '@/components/DeliveryNote'
import { formatQty, formatRate, formatUsd, formatVes, PAYMENT_LABELS, round2, todayInCaracas } from '@/lib/format'
import { acceptedPayments, fillTemplate, formatPhone, orderTemplateValues, orderTrackUrl, paymentStatusOf, useTemplates } from '@/lib/orders'
import { useCurrentRate } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { CloseShiftDialog, OpenShiftScreen, useRegister, useShift } from '@/pages/pos/ShiftControls'
import { DeliverOrderDialog } from '@/components/DeliverOrderDialog'

/** Driver's phone view: today's assigned orders, call/WhatsApp, deliver and charge. */
export function DriverPage() {
  const { membership, user, signOut, hasModule } = useAuth()
  const tenantId = membership!.tenant_id
  const allowed = membership!.role === 'owner' || membership!.role === 'admin' || (membership!.role === 'seller' && membership!.can_dispatch)
  const cashOn = hasModule('cash')
  const { registers, register, choose, loading } = useRegister(tenantId, cashOn)
  const shift = useShift(tenantId, cashOn ? register?.id : undefined)
  const [deliverOnly, setDeliverOnly] = useState(false)

  if (!allowed || !hasModule('delivery')) return <Navigate to="/" replace />

  if (cashOn && (loading || (register && shift.isPending))) {
    return <div className="p-6"><Skeleton className="h-48" /></div>
  }
  if (cashOn && register && !shift.data && !deliverOnly) {
    return (
      <>
      <div className="border-b px-5 py-2 text-right">
        <Button variant="outline" size="sm" onClick={() => setDeliverOnly(true)}>Ver pedidos sin abrir turno</Button>
      </div>
      <OpenShiftScreen
        tenantId={tenantId}
        companyName={`${membership!.tenant_name} · Reparto`}
        registers={registers}
        registerId={register.id}
        onChooseRegister={choose}
        posToken={null}
        sellerName={user?.full_name ?? ''}
        onSignOut={signOut}
      />
      </>
    )
  }

  return <DriverOrders tenantId={tenantId} registerId={cashOn ? register?.id ?? null : null} shift={shift.data ?? null}
    requiresShift={cashOn} onOpenShift={register ? () => setDeliverOnly(false) : undefined} />
}

function DriverOrders({ tenantId, registerId, shift, requiresShift, onOpenShift }: {
  tenantId: string
  registerId: string | null
  shift: import('@/pages/pos/ShiftControls').Shift | null
  requiresShift: boolean
  onOpenShift?: () => void
}) {
  const { membership, user, signOut } = useAuth()
  const queryClient = useQueryClient()
  const rate = useCurrentRate(tenantId)
  const templates = useTemplates(tenantId)
  const [delivering, setDelivering] = useState<DriverOrder | null>(null)
  const [closing, setClosing] = useState(false)
  const today = todayInCaracas()

  useEffect(() => {
    document.title = membership?.tenant_name ? `${membership.tenant_name} · Reparto | LlenApp` : 'Reparto · LlenApp'
  }, [membership?.tenant_name])

  const orders = useQuery({
    queryKey: ['my-orders', tenantId, user?.user_id],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, number, status, channel, contact_name, phone, address, zone_id, slot_id, delivery_date, payment_hint, notes, total_usd, driver_id, sale_id, created_at, bottles_delivered, bottles_collected, order_items(product_name, qty, fulfillment), zone:delivery_zones(name), slot:delivery_slots(name), order_payment_reports(method, amount, currency, reference, status)')
        .eq('order_items.fulfillment', 'delivery')
        .eq('tenant_id', tenantId)
        .eq('driver_id', user!.user_id)
        .lte('delivery_date', today)
        .in('status', ['confirmed', 'dispatched', 'delivered'])
        .order('delivery_date')
        .order('number')
      if (error) throw error
      return data
        .filter((o) => o.status !== 'delivered' || o.delivery_date === today)
        .map((o) => ({ ...o, total_usd: Number(o.total_usd), number: Number(o.number) }))
    },
  })
  type DriverOrder = NonNullable<typeof orders.data>[number]

  const dispatch = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('update_order', { p_order_id: id, p_status: 'dispatched' })
      if (error) throw error
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['my-orders', tenantId] }),
  })

  const pending = (orders.data ?? []).filter((o) => o.status !== 'delivered')
  const done = (orders.data ?? []).filter((o) => o.status === 'delivered')

  async function whatsapp(o: (typeof pending)[number]) {
    const { data: sig } = await supabase.rpc('get_order_signature', { p_order_id: o.id })
    const body = templates.data?.order_on_the_way ?? 'Hola {nombre}, tu pedido N° {numero} va en camino. Total: {total}.'
    const text = fillTemplate(body, orderTemplateValues({
      contact_name: o.contact_name, number: o.number, total_usd: o.total_usd,
      slot: o.slot?.name, company: membership!.tenant_name, link: sig ? orderTrackUrl(o.id, sig as string) : '',
    }))
    window.open(whatsAppHref(text, o.phone), '_blank', 'noopener')
  }

  return (
    <div className="min-h-svh pb-10">
      <header className="sticky top-0 z-10 border-b bg-card safe-top">
        <div className="flex h-14 items-center justify-between gap-2 px-5">
          <Logo name="Reparto" />
          <div className="flex items-center gap-1">
            {(membership!.role === 'owner' || membership!.role === 'admin') && (
              <Button variant="ghost" size="sm" asChild>
                <Link to="/panel"><LayoutDashboard aria-hidden /><span className="hidden sm:inline">Panel</span></Link>
              </Button>
            )}
            {membership!.role !== 'station' && (
              <Button variant="ghost" size="sm" asChild>
                <Link to="/pos"><ShoppingCart aria-hidden /><span className="hidden sm:inline">Punto de venta</span></Link>
              </Button>
            )}
            {shift && (
              <Button variant="outline" size="sm" onClick={() => setClosing(true)}>Cerrar turno</Button>
            )}
            {!shift && requiresShift && onOpenShift && <Button variant="outline" size="sm" onClick={onOpenShift}>Abrir turno</Button>}
            <Button variant="ghost" size="icon-sm" onClick={signOut} aria-label="Salir"><LogOut /></Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-lg space-y-3 px-4 pt-4">
        <p className="text-sm text-muted-foreground">
          {pending.length === 0 ? 'No tienes pedidos pendientes.' : `${pending.length} pedido(s) por entregar`}
          {rate.data ? ` · tasa ${formatRate(rate.data.rate_ves)}` : ''}
        </p>
        {orders.isPending && <Skeleton className="h-40" />}
        <ErrorText>{orders.isError ? toSpanishError(orders.error) : dispatch.isError ? toSpanishError(dispatch.error) : null}</ErrorText>

        {pending.map((o) => {
          const payState = paymentStatusOf(o.status, o.order_payment_reports, o.sale_id)
          return (
            <article key={o.id} className="rounded-2xl border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-display text-base font-extrabold">{o.contact_name}</p>
                  <p className="mt-0.5 font-mono text-xs text-muted-foreground">
                    #{String(o.number).padStart(4, '0')}
                    {o.slot?.name ? ` · ${o.slot.name}` : ''}
                    {o.delivery_date < today ? ' · atrasado' : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-display text-lg font-extrabold tabular-nums">{formatUsd(o.total_usd)}</p>
                  {rate.data && (
                    <p className="font-mono text-xs text-muted-foreground tabular-nums">
                      {formatVes(round2(o.total_usd * rate.data.rate_ves))}
                    </p>
                  )}
                </div>
              </div>
              <p className="mt-3 flex gap-1.5 rounded-xl bg-secondary/50 px-3 py-2 text-sm">
                <MapPin className="mt-0.5 size-4 shrink-0 text-primary-text" aria-hidden />
                <span>
                  {o.address}
                  {o.zone ? ` · ${o.zone.name}` : ''}
                </span>
              </p>
              <p className="mt-2.5 text-sm font-medium">
                {o.order_items.map((i) => `${formatQty(i.qty)}× ${i.product_name}`).join(', ')}
              </p>
              {payState === 'paid' ? (
                <p className="mt-1.5 inline-flex rounded-full bg-primary/15 px-2.5 py-0.5 text-xs font-semibold text-primary-text">
                  Ya pagó · solo entregar
                </p>
              ) : payState === 'reported' ? (
                <p className="mt-1.5 inline-flex rounded-full bg-warning-muted px-2.5 py-0.5 text-xs font-semibold text-warning">
                  Envió comprobante · en revisión
                </p>
              ) : o.payment_hint ? (
                <p className="mt-1.5 text-xs text-muted-foreground">Dijo que paga con {PAYMENT_LABELS[o.payment_hint]}</p>
              ) : null}
              {o.notes && <p className="mt-1.5 text-xs text-muted-foreground">Nota: {o.notes}</p>}
              <div className="mt-4 grid grid-cols-[auto_auto_1fr] gap-2">
                <Button variant="outline" className="h-11 px-3.5" asChild>
                  <a href={`tel:+${o.phone}`} aria-label={`Llamar a ${formatPhone(o.phone)}`}>
                    <Phone className="size-4" aria-hidden />
                  </a>
                </Button>
                <Button variant="outline" className="h-11 px-3.5" onClick={() => whatsapp(o)} aria-label="Escribir por WhatsApp">
                  <MessageCircle className="size-4" aria-hidden />
                </Button>
                {o.status === 'confirmed' ? (
                  <Button className="h-11 font-bold" onClick={() => dispatch.mutate(o.id)} disabled={dispatch.isPending}>
                    <Truck className="size-4" aria-hidden /> Salir a entregar
                  </Button>
                ) : (
                  <Button className="h-11 font-bold" disabled={!o.sale_id && requiresShift && !shift}
                    onClick={() => setDelivering(o)}>
                    {o.sale_id ? 'Confirmar entrega' : 'Entregar y cobrar'}
                  </Button>
                )}
              </div>
            </article>
          )
        })}

        {done.length > 0 && (
          <section className="pt-4">
            <h2 className="mb-2 text-base font-bold">Entregados hoy</h2>
            <ul className="divide-y rounded-lg border bg-card">
              {done.map((o) => (
                <li key={o.id} className="flex justify-between px-4 py-2.5 text-sm">
                  <span>#{String(o.number).padStart(4, '0')} {o.contact_name}</span>
                  <span className="tabular-nums">{formatUsd(o.total_usd)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {delivering && (delivering.sale_id || rate.data) && (
        <DeliverOrderDialog order={delivering} rate={rate.data?.rate_ves ?? 0} registerId={registerId} tenantId={tenantId}
          accepted={acceptedPayments(delivering.order_payment_reports)} onClose={() => setDelivering(null)} />
      )}
      {closing && shift && (
        <CloseShiftDialog shift={shift} posToken={null} onClose={() => setClosing(false)}
          onClosed={() => {
            setClosing(false)
            queryClient.invalidateQueries({ queryKey: ['shift', tenantId] })
          }} />
      )}
    </div>
  )
}
