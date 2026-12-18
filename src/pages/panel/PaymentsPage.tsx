import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, X } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { noteNumber } from '@/components/DeliveryNote'
import { ErrorText } from '@/components/Field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDateTime, formatUsd, formatVes } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'

type Tab = 'pending' | 'done'

/** Mobile payments: the owner checks each reference against the bank and marks it. */
export function PaymentsPage() {
  const { membership } = useAuth()
  const tenantId = membership!.tenant_id
  const [search] = useSearchParams()
  const shiftId = search.get('turno')
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<Tab>('pending')
  const [rejecting, setRejecting] = useState<number | null>(null)
  const [note, setNote] = useState('')

  const payments = useQuery({
    queryKey: ['mobile-payments', tenantId, tab, shiftId],
    queryFn: async () => {
      let q = supabase
        .from('sale_payments')
        .select('id, amount, amount_usd, reference, verification, verification_note, verified_at, sale:sales!inner(id, number, created_at, status, orders(id, channel))')
        .eq('tenant_id', tenantId)
        .eq('method', 'mobile_payment')
      if (shiftId) q = q.eq('sale.shift_id', shiftId).eq('sale.status', 'completed')
      q = tab === 'pending' ? q.eq('verification', 'pending') : q.in('verification', ['verified', 'rejected'])
      const sorted = q.order('id', { ascending: tab === 'pending' })
      const first = await sorted.range(0, 99)
      if (first.error) throw first.error
      if (!shiftId) return first.data
      const rows = [...first.data]
      for (let offset = 100; rows.length === offset; offset += 100) {
        const { data, error } = await sorted.range(offset, offset + 99)
        if (error) throw error
        rows.push(...data)
        if (!data.length) break
      }
      return rows
    },
  })

  const review = useMutation({
    mutationFn: async (v: { id: number; approve: boolean; note?: string }) => {
      const { error } = await supabase.rpc('verify_payment', { p_payment_id: v.id, p_approve: v.approve, p_note: v.note })
      if (error) throw error
    },
    onSuccess: () => {
      setRejecting(null)
      setNote('')
      queryClient.invalidateQueries({ queryKey: ['mobile-payments', tenantId] })
      queryClient.invalidateQueries({ queryKey: ['pending-mobile', tenantId] })
    },
  })

  const totals = { counter: 0, staff: 0, web: 0 }
  if (shiftId) {
    for (const payment of payments.data ?? []) {
      const orders = payment.sale.orders.filter((order) => order.id === payment.sale.id)
      const source = orders.some((order) => order.channel === 'web') ? 'web' : orders.length ? 'staff' : 'counter'
      totals[source] += Number(payment.amount)
    }
  }

  return (
    <>
      <PageHeader title={shiftId ? 'Pago móvil del turno' : 'Pago móvil'} description="Compara cada referencia con tu banco y márcala." />
      {shiftId && <Link to="/panel/caja" className="mb-4 inline-block text-sm text-primary-text">Volver a Caja</Link>}

      <div className="mb-5 inline-flex rounded-full border border-border bg-card p-1" role="tablist">
        {(['pending', 'done'] as Tab[]).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn('h-9 rounded-full px-4 text-[13px] transition-colors', tab === t ? 'bg-primary font-semibold text-primary-foreground shadow-sm' : 'font-medium text-muted-foreground hover:text-foreground')}
          >
            {t === 'pending' ? 'Por verificar' : 'Revisados'}
          </button>
        ))}
      </div>

      <ErrorText>{review.isError ? toSpanishError(review.error) : payments.isError ? toSpanishError(payments.error) : null}</ErrorText>

      {shiftId && payments.data && (
        <div className="mb-4 space-y-1 text-sm text-muted-foreground">
          <p>{payments.data.length} {payments.data.length === 1 ? 'pago' : 'pagos'} · {formatVes(totals.counter + totals.staff + totals.web)}</p>
          <p>Mostrador {formatVes(totals.counter)} · Pedidos de planta {formatVes(totals.staff)} · Pedidos web {formatVes(totals.web)}</p>
        </div>
      )}

      <section className="rounded-2xl border border-border/80 bg-card overflow-hidden">
        <ul className="divide-y divide-border/50">
          {payments.isPending &&
            Array.from({ length: 3 }, (_, i) => (
              <li key={i} className="px-5 py-3.5">
                <Skeleton className="h-10" />
              </li>
            ))}
          {payments.data?.map((p) => (
            <li key={p.id} className="px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1">
                  <p className="text-base font-bold font-display tabular-nums">{formatVes(Number(p.amount))}</p>
                  <p className="text-xs text-muted-foreground">
                    Ref. <span className="font-mono text-foreground">{p.reference}</span> · {formatUsd(Number(p.amount_usd))}
                  </p>
                  {p.sale && (
                    <p className="text-xs text-muted-foreground">
                      <Link to={`/panel/ventas/${p.sale.id}`} className="underline underline-offset-2">
                        Nota {noteNumber(Number(p.sale.number))}
                      </Link>{' '}
                      · {formatDateTime(p.sale.created_at)}
                      {shiftId && (p.sale.orders.some((order) => order.id === p.sale.id && order.channel === 'web')
                        ? ' · Pedido web'
                        : p.sale.orders.some((order) => order.id === p.sale.id) ? ' · Pedido de planta' : ' · Mostrador')}
                      {p.sale.status === 'voided' ? ' · anulada' : ''}
                    </p>
                  )}
                  {p.verification_note && <p className="text-xs text-muted-foreground">Nota: {p.verification_note}</p>}
                </div>
                {tab === 'pending' ? (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={review.isPending}
                      onClick={() => setRejecting(rejecting === p.id ? null : p.id)}
                    >
                      <X aria-hidden /> No llegó
                    </Button>
                    <Button size="sm" disabled={review.isPending} onClick={() => review.mutate({ id: p.id, approve: true })}>
                      <Check aria-hidden /> Llegó
                    </Button>
                  </div>
                ) : (
                  <Badge variant={p.verification === 'verified' ? 'success' : 'warning'}>
                    {p.verification === 'verified' ? 'Verificado' : 'No llegó'}
                  </Badge>
                )}
              </div>
              {rejecting === p.id && (
                <div className="mt-3 flex gap-2">
                  <Input
                    placeholder="¿Qué pasó? (opcional)"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={200}
                    autoFocus
                  />
                  <Button
                    variant="warning"
                    disabled={review.isPending}
                    onClick={() => review.mutate({ id: p.id, approve: false, note })}
                  >
                    Confirmar
                  </Button>
                </div>
              )}
            </li>
          ))}
          {payments.data?.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-muted-foreground">
              {tab === 'pending' ? 'No hay pagos por verificar.' : 'Aún no hay pagos revisados.'}
            </li>
          )}
        </ul>
      </section>
      {tab === 'pending' && (
        <p className="mt-3 text-xs text-muted-foreground">
          Si un pago no llegó, la venta sigue registrada: decide si la anulas desde Ventas o si el cliente paga de nuevo.
        </p>
      )}
    </>
  )
}
