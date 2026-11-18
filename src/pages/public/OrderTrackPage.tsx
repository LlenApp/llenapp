import { useEffect } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { Logo } from '@/components/Logo'
import { formatDate, formatDateTime, formatQty, formatUsd } from '@/lib/format'
import { ORDER_STATUS_LABELS, publicOrderSchema } from '@/lib/orders'
import { PayOrderCard } from './PayOrderCard'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

const STEPS = ['new', 'confirmed', 'dispatched', 'delivered'] as const

/** Public order tracking (signed link). Refreshes every minute. */
export function OrderTrackPage() {
  const { orderId = '' } = useParams()
  const [params] = useSearchParams()
  const signature = params.get('s') ?? ''
  const valid = /^[0-9a-f-]{36}$/i.test(orderId) && /^[0-9a-f]{24}$/.test(signature)

  const order = useQuery({
    queryKey: ['track', orderId, signature],
    enabled: valid,
    refetchInterval: 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_public_order', { p_order_id: orderId, p_signature: signature })
      if (error) throw error
      return data ? publicOrderSchema.parse(data) : null
    },
  })

  const company = order.data?.company.name
  useEffect(() => {
    if (company) document.title = `Tu pedido · ${company}`
  }, [company])

  if (!valid || order.isError || (order.isSuccess && !order.data)) {
    return (
      <main className="flex min-h-svh items-center justify-center px-4 text-center">
        <div>
          <h1 className="text-lg font-semibold">No encontramos este pedido</h1>
          <p className="mt-1 text-sm text-muted-foreground">El enlace está incompleto o fue modificado.</p>
        </div>
      </main>
    )
  }

  if (order.isPending) {
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64" />
      </main>
    )
  }

  const o = order.data!
  const cancelled = o.status === 'cancelled'
  const current = STEPS.indexOf(o.status as (typeof STEPS)[number])

  return (
    <main className="mx-auto max-w-lg px-4 py-8">
      <Logo name={o.company.name} className="mb-6" />
      <div className="rounded-lg border bg-card p-5">
        <div className="flex items-baseline justify-between">
          <h1 className="text-lg font-semibold">Pedido N° {String(o.number).padStart(4, '0')}</h1>
          <span className={cn('text-sm font-medium', cancelled ? 'text-destructive' : 'text-primary')}>{ORDER_STATUS_LABELS[o.status]}</span>
        </div>
        <p className="text-sm text-muted-foreground">
          {formatDate(o.delivery_date)}
          {o.slot ? ` · turno de la ${o.slot.toLowerCase()}` : ''}
          {o.zone ? ` · ${o.zone}` : ''}
        </p>

        {!cancelled && (
          <ol className="mt-5 space-y-3">
            {STEPS.map((s, i) => (
              <li key={s} className="flex items-center gap-3">
                <span
                  className={cn(
                    'flex size-6 items-center justify-center rounded-full border text-xs',
                    i <= current ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground',
                  )}
                >
                  {i <= current ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
                </span>
                <span className={i <= current ? 'text-sm font-medium' : 'text-sm text-muted-foreground'}>{ORDER_STATUS_LABELS[s]}</span>
              </li>
            ))}
          </ol>
        )}

        <ul className="mt-5 space-y-1 border-t pt-4 text-sm">
          {o.items.map((i, idx) => (
            <li key={idx} className="flex justify-between">
              <span>{formatQty(i.qty)} × {i.name}</span>
              <span className="tabular-nums">{formatUsd(i.qty * i.unit_price_usd)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 flex justify-between font-semibold">
          <span>Total aproximado</span>
          <span className="tabular-nums">{formatUsd(o.total_usd)}</span>
        </p>
        <p className="mt-4 text-xs text-muted-foreground">
          Pedido hecho el {formatDateTime(o.created_at)}. Esta página se actualiza sola.
        </p>
      </div>

      {!cancelled && o.status !== 'delivered' && (
        <div className="mt-4">
          {o.payment_status === 'paid' ? (
            <p role="status" className="flex items-center gap-2 rounded-lg border bg-card p-4 text-sm text-primary">
              <Check className="size-4" aria-hidden /> Pago confirmado. ¡Gracias!
            </p>
          ) : o.payment_status === 'reported' ? (
            <p role="status" className="rounded-lg border bg-card p-4 text-sm">
              Recibimos tu comprobante. Lo estamos revisando; te avisamos si hay algún problema.
            </p>
          ) : (
            <PayOrderCard
              orderId={o.id}
              signature={signature}
              totalUsd={o.total_usd}
              rate={o.rate_ves}
              payments={o.company.payments ?? {}}
              onReported={() => order.refetch()}
            />
          )}
        </div>
      )}
    </main>
  )
}
