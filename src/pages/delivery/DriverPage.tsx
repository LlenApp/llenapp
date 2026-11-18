import { useState } from 'react'
import { Link, Navigate } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { LogOut, MapPin, MessageCircle, Phone, ShoppingCart, Truck } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorText, Field } from '@/components/Field'
import { Logo } from '@/components/Logo'
import { noteSchema, noteUrl, noteWhatsAppText, whatsAppHref } from '@/components/DeliveryNote'
import { formatQty, formatRate, formatUsd, formatVes, PAYMENT_LABELS, round2, todayInCaracas } from '@/lib/format'
import { fillTemplate, formatPhone, orderTemplateValues, orderTrackUrl, useTemplates } from '@/lib/orders'
import { useCurrentRate } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { PaymentPanel, type PaymentResult } from '@/pages/pos/PaymentPanel'
import { CloseShiftDialog, OpenShiftScreen, useRegister, useShift } from '@/pages/pos/ShiftControls'
import type { OrderRow } from '@/pages/panel/DispatchPage'

/** Driver's phone view: today's assigned orders, call/WhatsApp, deliver and charge. */
export function DriverPage() {
  const { membership, user, signOut, hasModule } = useAuth()
  const tenantId = membership!.tenant_id
  const allowed = membership!.role === 'owner' || membership!.role === 'admin' || (membership!.role === 'seller' && membership!.can_dispatch)
  const cashOn = hasModule('cash')
  const { registers, register, choose, loading } = useRegister(tenantId, cashOn)
  const shift = useShift(tenantId, cashOn ? register?.id : undefined)

  if (!allowed || !hasModule('delivery')) return <Navigate to="/" replace />

  if (cashOn && (loading || (register && shift.isPending))) {
    return <div className="p-6"><Skeleton className="h-48" /></div>
  }
  if (cashOn && register && !shift.data) {
    return (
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
    )
  }

  return <DriverOrders tenantId={tenantId} registerId={cashOn ? register?.id ?? null : null} shift={shift.data ?? null} />
}

function DriverOrders({ tenantId, registerId, shift }: { tenantId: string; registerId: string | null; shift: import('@/pages/pos/ShiftControls').Shift | null }) {
  const { membership, user, signOut } = useAuth()
  const queryClient = useQueryClient()
  const rate = useCurrentRate(tenantId)
  const templates = useTemplates(tenantId)
  const [delivering, setDelivering] = useState<OrderRow | null>(null)
  const [closing, setClosing] = useState(false)
  const today = todayInCaracas()

  const orders = useQuery({
    queryKey: ['my-orders', tenantId, user?.user_id],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, number, status, channel, contact_name, phone, address, zone_id, slot_id, delivery_date, payment_hint, notes, total_usd, driver_id, created_at, bottles_delivered, bottles_collected, order_items(product_name, qty), zone:delivery_zones(name), slot:delivery_slots(name)')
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
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-2 border-b bg-card px-4">
        <Logo name="Reparto" />
        <div className="flex items-center gap-1">
          {membership!.role !== 'station' && (
            <Button variant="ghost" size="sm" asChild>
              <Link to="/pos"><ShoppingCart aria-hidden /><span className="hidden sm:inline">Punto de venta</span></Link>
            </Button>
          )}
          {shift && (
            <Button variant="outline" size="sm" onClick={() => setClosing(true)}>Cerrar turno</Button>
          )}
          <Button variant="ghost" size="icon-sm" onClick={signOut} aria-label="Salir"><LogOut /></Button>
        </div>
      </header>

      <main className="mx-auto max-w-lg space-y-3 px-4 pt-4">
        <p className="text-sm text-muted-foreground">
          {pending.length === 0 ? 'No tienes pedidos pendientes.' : `${pending.length} pedido(s) por entregar`}
          {rate.data ? ` · tasa ${formatRate(rate.data.rate_ves)}` : ''}
        </p>
        {orders.isPending && <Skeleton className="h-40" />}
        <ErrorText>{orders.isError ? toSpanishError(orders.error) : dispatch.isError ? toSpanishError(dispatch.error) : null}</ErrorText>

        {pending.map((o) => (
          <article key={o.id} className="rounded-lg border bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-medium">{o.contact_name}</p>
                <p className="font-mono text-xs text-muted-foreground">
                  #{String(o.number).padStart(4, '0')} · {o.slot?.name ?? ''}{o.delivery_date < today ? ' · atrasado' : ''}
                </p>
              </div>
              <div className="text-right">
                <p className="font-mono font-semibold">{formatUsd(o.total_usd)}</p>
                {rate.data && <p className="font-mono text-xs text-muted-foreground">{formatVes(round2(o.total_usd * rate.data.rate_ves))}</p>}
              </div>
            </div>
            <p className="mt-2 flex gap-1.5 text-sm"><MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />{o.address}{o.zone ? ` · ${o.zone.name}` : ''}</p>
            <p className="mt-1 text-sm">{o.order_items.map((i) => `${formatQty(i.qty)} ${i.product_name}`).join(', ')}</p>
            {o.payment_hint && <p className="mt-1 text-xs text-muted-foreground">Dijo que paga con {PAYMENT_LABELS[o.payment_hint]}</p>}
            {o.notes && <p className="mt-1 text-xs">Nota: {o.notes}</p>}
            <div className="mt-3 grid grid-cols-3 gap-2">
              <Button variant="outline" asChild><a href={`tel:+${o.phone}`} aria-label={`Llamar a ${formatPhone(o.phone)}`}><Phone aria-hidden /></a></Button>
              <Button variant="outline" onClick={() => whatsapp(o)} aria-label="Escribir por WhatsApp"><MessageCircle aria-hidden /></Button>
              {o.status === 'confirmed' ? (
                <Button onClick={() => dispatch.mutate(o.id)} disabled={dispatch.isPending}><Truck aria-hidden /> Salir</Button>
              ) : (
                <Button onClick={() => setDelivering(o as unknown as OrderRow)}>Entregar</Button>
              )}
            </div>
          </article>
        ))}

        {done.length > 0 && (
          <section className="pt-4">
            <h2 className="mb-2 text-sm font-semibold">Entregados hoy</h2>
            <ul className="divide-y rounded-lg border bg-card">
              {done.map((o) => (
                <li key={o.id} className="flex justify-between px-4 py-2.5 text-sm">
                  <span>#{String(o.number).padStart(4, '0')} {o.contact_name}</span>
                  <span className="font-mono">{formatUsd(o.total_usd)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {delivering && rate.data && (
        <DeliverDialog order={delivering} rate={rate.data.rate_ves} registerId={registerId} tenantId={tenantId}
          onClose={() => setDelivering(null)} />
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

function DeliverDialog({ order, rate, registerId, tenantId, onClose }: { order: OrderRow; rate: number; registerId: string | null; tenantId: string; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [step, setStep] = useState<'bottles' | 'pay' | 'done'>('bottles')
  const [left, setLeft] = useState('0')
  const [collected, setCollected] = useState('0')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [noteLink, setNoteLink] = useState<string | null>(null)
  const [noteText, setNoteText] = useState('')

  async function charge(p: PaymentResult) {
    setBusy(true)
    setError(null)
    const { error: rpcError } = await supabase.rpc('deliver_order', {
      p_order_id: order.id,
      p_payments: p.payments,
      p_change_usd: p.changeUsd,
      p_change_ves: p.changeVes,
      p_register_id: (registerId ?? null) as string,
      p_bottles_delivered: Number(left || 0),
      p_bottles_collected: Number(collected || 0),
    })
    if (rpcError) {
      setBusy(false)
      setError(toSpanishError(rpcError))
      return
    }
    const { data } = await supabase.rpc('get_sale_note', { p_sale_id: order.id })
    setBusy(false)
    const parsed = noteSchema.safeParse(data)
    if (parsed.success && parsed.data.signature) {
      const link = noteUrl(parsed.data.id, parsed.data.signature)
      setNoteLink(link)
      setNoteText(noteWhatsAppText(parsed.data, link))
    }
    setStep('done')
    queryClient.invalidateQueries({ queryKey: ['my-orders', tenantId] })
    queryClient.invalidateQueries({ queryKey: ['orders', tenantId] })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto p-0">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle>Entregar #{String(order.number).padStart(4, '0')} · {order.contact_name}</DialogTitle>
          <DialogDescription>Se cobra con los precios y la tasa de hoy.</DialogDescription>
        </DialogHeader>
        {step === 'bottles' && (
          <div className="space-y-4 px-6 pb-6">
            <div className="grid grid-cols-2 gap-3">
              <Field id="b-left" label="Botellones que dejó" hint="Nuestros, llenos">
                <Input id="b-left" inputMode="numeric" className="font-mono" value={left} onChange={(e) => setLeft(e.target.value.replace(/\D/g, '').slice(0, 3))} />
              </Field>
              <Field id="b-col" label="Vacíos que recogió">
                <Input id="b-col" inputMode="numeric" className="font-mono" value={collected} onChange={(e) => setCollected(e.target.value.replace(/\D/g, '').slice(0, 3))} />
              </Field>
            </div>
            <Button className="w-full" size="pos" onClick={() => setStep('pay')}>Cobrar {formatUsd(order.total_usd)}</Button>
          </div>
        )}
        {step === 'pay' && (
          <div className="h-[70svh]">
            <PaymentPanel totalUsd={order.total_usd} rate={rate} busy={busy} error={error} onConfirm={charge} onCancel={() => setStep('bottles')} />
          </div>
        )}
        {step === 'done' && (
          <div className="space-y-3 px-6 pb-6">
            <p className="text-sm">Entrega registrada. El pedido pasó a "Entregado".</p>
            {noteLink && (
              <Button asChild className="w-full" variant="outline">
                <a href={whatsAppHref(noteText, order.phone)} target="_blank" rel="noreferrer"><MessageCircle aria-hidden /> Enviar nota por WhatsApp</a>
              </Button>
            )}
            <Button className="w-full" onClick={onClose}>Listo</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
