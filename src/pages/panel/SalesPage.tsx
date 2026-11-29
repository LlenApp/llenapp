import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Ban, Download, MessageCircle, Printer } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { DeliveryNote, noteNumber, noteSchema, noteUrl, noteWhatsAppText, whatsAppHref } from '@/components/DeliveryNote'
import { ErrorText, Field, WarningBox } from '@/components/Field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { downloadCsv } from '@/lib/csv'
import { formatTime, formatUsd, formatVes, todayInCaracas } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'

/** Day boundaries in Caracas (UTC-4, no DST). */
function dayRange(day: string) {
  const start = new Date(`${day}T00:00:00-04:00`)
  const end = new Date(start.getTime() + 24 * 3600_000)
  return { start: start.toISOString(), end: end.toISOString() }
}

export function SalesPage() {
  const { membership } = useAuth()
  const tenantId = membership!.tenant_id
  const [day, setDay] = useState(todayInCaracas)

  const sales = useQuery({
    queryKey: ['sales', tenantId, day],
    queryFn: async () => {
      const { start, end } = dayRange(day)
      const { data, error } = await supabase
        .from('sales')
        .select('id, number, status, total_usd, total_ves, created_at, seller_id, stock_warning')
        .eq('tenant_id', tenantId)
        .gte('created_at', start)
        .lt('created_at', end)
        .order('created_at', { ascending: false })
      if (error) throw error

      const ids = [...new Set(data.map((s) => s.seller_id))]
      const { data: people } = ids.length
        ? await supabase.from('profiles').select('id, full_name').in('id', ids)
        : { data: [] as { id: string; full_name: string }[] }
      const names = new Map((people ?? []).map((p) => [p.id, p.full_name]))
      return data.map((s) => ({ ...s, seller: names.get(s.seller_id) ?? '' }))
    },
  })

  const completed = (sales.data ?? []).filter((s) => s.status === 'completed')
  const totalUsd = completed.reduce((sum, s) => sum + Number(s.total_usd), 0)
  const totalVes = completed.reduce((sum, s) => sum + Number(s.total_ves), 0)

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Ventas" description="Notas de entrega del día. Las ventas no se borran: se anulan." />
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={(sales.data?.length ?? 0) === 0}
            title="Descargar ventas del día para Excel"
            onClick={() =>
              downloadCsv(
                `ventas_${day}`,
                ['Nota N°', 'Hora', 'Vendedor', 'Estado', 'Total USD', 'Total Bs'],
                (sales.data ?? []).map((s) => [
                  noteNumber(Number(s.number)),
                  formatTime(s.created_at),
                  s.seller || 'Vendedor',
                  s.status === 'voided' ? 'Anulada' : 'Completada',
                  Number(s.total_usd),
                  Number(s.total_ves),
                ]),
              )
            }
          >
            <Download aria-hidden /> CSV
          </Button>
          <Input
            type="date"
            aria-label="Día"
            value={day}
            max={todayInCaracas()}
            onChange={(e) => e.target.value && setDay(e.target.value)}
            className="w-auto"
          />
        </div>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat label="Ventas" value={String(completed.length)} />
        <Stat label="Total $" value={formatUsd(totalUsd)} />
        <Stat label="Total Bs" value={formatVes(totalVes)} />
      </div>

      <section className="rounded-2xl border border-border/80 bg-card overflow-hidden">
        <ul className="divide-y divide-border/50">
          {sales.isPending &&
            Array.from({ length: 4 }, (_, i) => (
              <li key={i} className="px-5 py-3.5">
                <Skeleton className="h-5 w-2/3" />
              </li>
            ))}
          {sales.data?.map((s) => (
            <li key={s.id}>
              <Link to={`/panel/ventas/${s.id}`} className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-accent/40">
                <span className="text-sm font-mono tabular-nums text-muted-foreground">{noteNumber(Number(s.number))}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{s.seller || 'Vendedor'}</span>
                  <span className="text-xs text-muted-foreground">{formatTime(s.created_at)}</span>
                </span>
                {s.stock_warning && s.status === 'completed' && <Badge variant="warning">Revisar</Badge>}
                {s.status === 'voided' && <Badge variant="outline">Anulada</Badge>}
                <span className={s.status === 'voided' ? 'font-mono tabular-nums text-muted-foreground line-through' : 'font-mono font-semibold tabular-nums'}>
                  {formatUsd(Number(s.total_usd))}
                </span>
              </Link>
            </li>
          ))}
          {sales.data?.length === 0 && (
            <li className="px-5 py-8 text-center text-sm text-muted-foreground">No hubo ventas este día.</li>
          )}
        </ul>
      </section>
    </>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border/80 bg-card px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 truncate text-lg font-bold font-display tabular-nums">{value}</p>
    </div>
  )
}

export function SaleDetailPage() {
  const { saleId } = useParams()
  const queryClient = useQueryClient()
  const [voiding, setVoiding] = useState(false)

  const note = useQuery({
    queryKey: ['sale-note', saleId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_sale_note', { p_sale_id: saleId! })
      if (error) throw error
      return noteSchema.parse(data)
    },
  })

  const detail = useQuery({
    queryKey: ['sale-detail', saleId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('sales')
        .select('void_reason, voided_at, stock_warning, sale_payments(method, reference, verification)')
        .eq('id', saleId!)
        .single()
      if (error) throw error
      return data
    },
  })

  const link = note.data?.signature ? noteUrl(note.data.id, note.data.signature) : undefined

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-4 -ml-2">
        <Link to="/panel/ventas">
          <ArrowLeft aria-hidden /> Ventas
        </Link>
      </Button>

      {note.isPending ? (
        <Skeleton className="h-96 max-w-sm" />
      ) : note.isError ? (
        <ErrorText>{toSpanishError(note.error)}</ErrorText>
      ) : (
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <DeliveryNote note={note.data} link={link} className="lg:mx-0" />
          <div className="w-full max-w-sm space-y-3">
            {detail.data?.stock_warning && note.data.status === 'completed' && (
              <WarningBox>Esta venta se hizo sin suficiente agua o existencia registrada.</WarningBox>
            )}
            {detail.data?.sale_payments
              .filter((p) => p.method === 'mobile_payment')
              .map((p, i) => (
                <p key={i} className="text-sm">
                  Pago móvil ref. <span className="font-mono">{p.reference}</span>{' '}
                  <Badge variant={p.verification === 'verified' ? 'success' : 'warning'}>
                    {p.verification === 'verified' ? 'Verificado' : p.verification === 'rejected' ? 'Rechazado' : 'Por verificar'}
                  </Badge>
                </p>
              ))}
            {note.data.status === 'voided' && detail.data?.void_reason && (
              <p className="text-sm text-muted-foreground">Motivo de anulación: {detail.data.void_reason}</p>
            )}
            {link && (
              <Button asChild variant="outline" className="w-full">
                <a href={whatsAppHref(noteWhatsAppText(note.data, link))} target="_blank" rel="noreferrer">
                  <MessageCircle aria-hidden /> Enviar por WhatsApp
                </a>
              </Button>
            )}
            <Button variant="outline" className="w-full" onClick={() => window.print()}>
              <Printer aria-hidden /> Imprimir o PDF
            </Button>
            {note.data.status === 'completed' && (
              <Button variant="outline" className="w-full text-destructive" onClick={() => setVoiding(true)}>
                <Ban aria-hidden /> Anular venta
              </Button>
            )}
          </div>
        </div>
      )}

      {voiding && note.data && (
        <VoidDialog
          saleId={saleId!}
          number={note.data.number}
          onClose={() => setVoiding(false)}
          onDone={() => {
            setVoiding(false)
            queryClient.invalidateQueries({ queryKey: ['sale-note', saleId] })
            queryClient.invalidateQueries({ queryKey: ['sale-detail', saleId] })
            queryClient.invalidateQueries({ queryKey: ['sales'] })
            queryClient.invalidateQueries({ queryKey: ['tanks'] })
            queryClient.invalidateQueries({ queryKey: ['products'] })
          }}
        />
      )}
    </>
  )
}

function VoidDialog({ saleId, number, onClose, onDone }: { saleId: string; number: number; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const voidSale = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('void_sale', { p_sale_id: saleId, p_reason: reason })
      if (error) throw error
    },
    onSuccess: onDone,
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (reason.trim().length < 5) return setError('Explica el motivo (mínimo 5 letras).')
    setError(null)
    voidSale.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Anular nota N° {noteNumber(number)}</DialogTitle>
          <DialogDescription>
            El agua y la existencia vuelven al inventario. Queda registrado quién la anuló, cuándo y por qué. No se puede deshacer.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <Field id="void-reason" label="Motivo">
            <Input id="void-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} autoFocus />
          </Field>
          <ErrorText>{error ?? (voidSale.isError ? toSpanishError(voidSale.error) : null)}</ErrorText>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" variant="destructive" disabled={voidSale.isPending}>
              Anular venta
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
