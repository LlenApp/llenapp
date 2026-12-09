import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Check, MessageCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ErrorText, Field } from '@/components/Field'
import { noteSchema, noteUrl, noteWhatsAppText, whatsAppHref } from '@/components/DeliveryNote'
import { formatUsd, formatVes, PAYMENT_LABELS, round2 } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { PaymentPanel, type PaymentResult } from '@/pages/pos/PaymentPanel'

export type DeliverableOrder = {
  id: string
  number: number
  contact_name: string
  phone: string
  total_usd: number
  sale_id?: string | null
}

export type AcceptedPayment = { method: string; amount: number; currency: string; reference: string | null }

/**
 * Deliver + charge an order (driver or owner). If the customer already paid
 * and the owner accepted the proof, one tap closes it with that payment.
 */
export function DeliverOrderDialog({
  order,
  rate,
  registerId,
  tenantId,
  accepted,
  onClose,
}: {
  order: DeliverableOrder
  rate: number
  registerId: string | null
  tenantId: string
  accepted: AcceptedPayment[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [step, setStep] = useState<'bottles' | 'pay' | 'done'>('bottles')
  const [left, setLeft] = useState('0')
  const [collected, setCollected] = useState('0')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string } | null>(null)
  const [refs, setRefs] = useState(() => accepted.map((a) => a.reference ?? ''))
  const prepaid = accepted.length > 0
  const prepaidUsd = round2(accepted.reduce((sum, a) => sum + (a.currency === 'USD' ? a.amount : a.amount / rate), 0))
  const short = prepaid && prepaidUsd + 0.01 < order.total_usd

  async function deliver(p: PaymentResult) {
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
    const { data } = await supabase.rpc('get_sale_note', { p_sale_id: order.sale_id ?? order.id })
    setBusy(false)
    const parsed = noteSchema.safeParse(data)
    if (parsed.success && parsed.data.signature) {
      setNote({ text: noteWhatsAppText(parsed.data, noteUrl(parsed.data.id, parsed.data.signature)) })
    }
    setStep('done')
    for (const key of ['my-orders', 'orders', 'order-detail', 'orders-list', 'customers-db', 'customer-detail', 'shift']) {
      queryClient.invalidateQueries({ queryKey: [key, tenantId] })
    }
    queryClient.invalidateQueries({ queryKey: ['order-detail', order.id] })
  }

  function deliverPrepaid() {
    const bad = accepted.findIndex((a, i) => a.method === 'mobile_payment' && !/^[0-9]{4,20}$/.test(refs[i].trim()))
    if (bad >= 0) return setError('Escribe la referencia del pago móvil (solo números, mínimo 4).')
    deliver({
      payments: accepted.map((a, i) => ({
        method: a.method as PaymentResult['payments'][number]['method'],
        amount: a.amount,
        reference: refs[i].trim() || undefined,
      })),
      changeUsd: 0,
      changeVes: 0,
    })
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto p-0">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle>Entregar #{String(order.number).padStart(4, '0')} · {order.contact_name}</DialogTitle>
          <DialogDescription>{order.sale_id ? 'Cobrado en planta. Confirma la entrega.' : 'Se cobra con los precios del pedido y la tasa de hoy.'}</DialogDescription>
        </DialogHeader>

        {step === 'bottles' && (
          <div className="space-y-4 px-6 pb-6">
            <div className="grid grid-cols-2 gap-3">
              <Field id="b-left" label="Botellones que dejó" hint="Nuestros, llenos">
                <Input id="b-left" inputMode="numeric" className="tabular-nums" value={left} onChange={(e) => setLeft(e.target.value.replace(/\D/g, '').slice(0, 3))} />
              </Field>
              <Field id="b-col" label="Vacíos que recogió">
                <Input id="b-col" inputMode="numeric" className="tabular-nums" value={collected} onChange={(e) => setCollected(e.target.value.replace(/\D/g, '').slice(0, 3))} />
              </Field>
            </div>

            {order.sale_id ? (
              <>
                <ErrorText>{error}</ErrorText>
                <Button className="w-full" disabled={busy} onClick={() => void deliver({
                  payments: [], changeUsd: 0, changeVes: 0,
                })}>Confirmar entrega</Button>
              </>
            ) : prepaid ? (
              <div className="space-y-2 rounded-md border border-primary/30 bg-accent p-3">
                <p className="flex items-center gap-2 text-sm font-medium text-accent-foreground"><Check className="size-4" aria-hidden /> Ya pagó (comprobante aceptado)</p>
                {accepted.map((a, i) => (
                  <div key={i} className="flex items-center justify-between gap-2">
                    <p className="text-xs">
                      {PAYMENT_LABELS[a.method] ?? a.method}: {a.currency === 'USD' ? formatUsd(a.amount) : formatVes(a.amount)}
                    </p>
                    <Input aria-label="Referencia" placeholder="Referencia" className="h-8 w-36 font-mono text-xs" value={refs[i]}
                      onChange={(e) => setRefs(refs.map((r, j) => (j === i ? e.target.value.replace(/\s/g, '').slice(0, 30) : r)))} />
                  </div>
                ))}
                {short && (
                  <p className="text-xs text-warning">
                    Lo pagado ({formatUsd(prepaidUsd)} a la tasa de hoy) no cubre el total. Cobra la diferencia con "Cobrar de otra forma".
                  </p>
                )}
                <ErrorText>{error}</ErrorText>
                <Button className="w-full" size="pos" disabled={busy || short} onClick={deliverPrepaid}>Entregar (ya pagó)</Button>
                <Button variant="ghost" className="w-full" onClick={() => setStep('pay')}>Cobrar de otra forma</Button>
              </div>
            ) : (
              <Button className="w-full" size="pos" onClick={() => setStep('pay')}>Cobrar {formatUsd(order.total_usd)}</Button>
            )}
          </div>
        )}

        {step === 'pay' && (
          <div className="h-[70svh]">
            <PaymentPanel totalUsd={order.total_usd} rate={rate} busy={busy} error={error} onConfirm={deliver} onCancel={() => setStep('bottles')} />
          </div>
        )}

        {step === 'done' && (
          <div className="space-y-3 px-6 pb-6">
            <p className="text-sm">Entrega registrada. El pedido pasó a "Entregado".</p>
            {note && (
              <Button asChild className="w-full" variant="outline">
                <a href={whatsAppHref(note.text, order.phone)} target="_blank" rel="noreferrer"><MessageCircle aria-hidden /> Enviar nota por WhatsApp</a>
              </Button>
            )}
            <Button className="w-full" onClick={onClose}>Listo</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
