import { useEffect } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Check, MessageCircle } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { LlenappWordmark, Logo } from '@/components/Logo'
import { formatDate, formatDateTime, formatQty, formatUsd, formatVes, round2 } from '@/lib/format'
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
    document.title = company ? `Tu pedido · ${company} | Llenapp` : 'Seguimiento de pedido · Llenapp'
  }, [company])

  if (!valid || order.isError || (order.isSuccess && !order.data)) {
    return (
      <main className="flex min-h-svh items-center justify-center px-4 text-center">
        <div className="max-w-sm rounded-2xl border bg-card p-6">
          <h1 className="font-display text-lg font-extrabold">No encontramos este pedido</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">El enlace está incompleto o fue modificado.</p>
        </div>
      </main>
    )
  }

  if (order.isPending) {
    return (
      <main className="mx-auto max-w-xl space-y-4 px-4 py-8">
        <Skeleton className="h-10 w-48 rounded-xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </main>
    )
  }

  const o = order.data!
  const cancelled = o.status === 'cancelled'
  const current = STEPS.indexOf(o.status as (typeof STEPS)[number])
  const progressPct = cancelled ? 0 : Math.round(((Math.max(current, 0) + 1) / STEPS.length) * 100)
  const companyDigits = o.company.phone?.replace(/\D/g, '')

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between gap-3">
        <Logo name={o.company.name} />
        {companyDigits && (
          <a
            href={`https://wa.me/${companyDigits.startsWith('0') ? `58${companyDigits.slice(1)}` : companyDigits}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:border-primary/40 hover:text-primary"
          >
            <MessageCircle className="size-3.5 text-primary" aria-hidden /> WhatsApp
          </a>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border bg-card">
        <div className="border-b p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="font-mono text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                Seguimiento en vivo
              </p>
              <h1 className="mt-0.5 font-display text-xl font-extrabold">Pedido N° {String(o.number).padStart(4, '0')}</h1>
            </div>
            <span
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-semibold',
                cancelled
                  ? 'border-destructive/30 bg-destructive-muted text-destructive'
                  : 'border-primary/30 bg-primary/10 text-primary',
              )}
            >
              {ORDER_STATUS_LABELS[o.status]}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {formatDate(o.delivery_date)}
            {o.slot ? ` · turno ${o.slot.toLowerCase()}` : ''}
            {o.zone ? ` · ${o.zone}` : ''}
          </p>

          {!cancelled && (
            <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-border">
              <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${progressPct}%` }} />
            </div>
          )}
        </div>

        <div className="p-5">
          {!cancelled && (
            <ol className="space-y-3">
              {STEPS.map((s, i) => (
                <li key={s} className="flex items-center gap-3">
                  <span
                    className={cn(
                      'flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold',
                      i <= current
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-secondary text-muted-foreground',
                    )}
                  >
                    {i <= current ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
                  </span>
                  <span className={i <= current ? 'text-sm font-semibold text-foreground' : 'text-sm text-muted-foreground'}>
                    {ORDER_STATUS_LABELS[s]}
                  </span>
                </li>
              ))}
            </ol>
          )}

          <ul className="mt-5 space-y-2 border-t pt-4 text-sm">
            {o.items.map((i, idx) => (
              <li key={idx} className="flex justify-between gap-2">
                <span>
                  <strong className="font-mono">{formatQty(i.qty)}×</strong> {i.name}
                </span>
                <span className="font-mono tabular-nums">{formatUsd(i.qty * i.unit_price_usd)}</span>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex items-baseline justify-between rounded-xl border bg-secondary/50 px-4 py-3">
            <span className="text-xs font-medium text-muted-foreground">Total aproximado</span>
            <div className="text-right">
              <p className="font-display text-xl font-extrabold tabular-nums">{formatUsd(o.total_usd)}</p>
              {o.rate_ves ? (
                <p className="font-mono text-xs text-muted-foreground tabular-nums">
                  {formatVes(round2(o.total_usd * o.rate_ves))}
                </p>
              ) : null}
            </div>
          </div>

          <p className="mt-4 text-xs text-muted-foreground">
            Pedido hecho el {formatDateTime(o.created_at)}. Esta página se actualiza automáticamente.
          </p>
        </div>
      </div>

      {!cancelled && o.status !== 'delivered' && (
        <div className="mt-4">
          {o.payment_status === 'paid' ? (
            <p role="status" className="flex items-center gap-2 rounded-2xl border border-primary/30 bg-card p-4 text-sm font-semibold text-primary">
              <Check className="size-4" aria-hidden /> Pago confirmado. ¡Gracias!
            </p>
          ) : o.payment_status === 'reported' ? (
            <p role="status" className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">
              Recibimos tu comprobante. Lo estamos revisando; te avisamos por WhatsApp si hace falta algo.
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

      <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
        <span>Con tecnología</span>
        <Link to="/" className="text-foreground hover:opacity-90">
          <LlenappWordmark size="sm" />
        </Link>
      </p>
    </main>
  )
}
