import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { z } from 'zod'
import { formatDateTime, formatQty, formatRate, formatUsd, formatVes, PAYMENT_LABELS } from '@/lib/format'
import { LlenappWordmark } from '@/components/Logo'
import { cn } from '@/lib/utils'
import { PRICE_MODES } from '@/lib/plantOperations'

const num = z.coerce.number()

export const noteSchema = z.object({
  id: z.string().uuid(),
  number: num,
  status: z.enum(['completed', 'voided']),
  created_at: z.string(),
  timezone: z.string(),
  company: z.object({
    name: z.string(),
    legal_name: z.string().nullable(),
    tax_id: z.string().nullable(),
    phone: z.string().nullable(),
    address: z.string().nullable(),
  }),
  seller: z.string(),
  customer_name: z.string().nullable(),
  rate_ves: num,
  rate_date: z.string(),
  total_usd: num,
  total_ves: num,
  paid_usd: num,
  change_usd: num,
  change_ves: num,
  voided_at: z.string().nullable(),
  items: z.array(z.object({
    name: z.string(), qty: num, unit_price_usd: num, line_total_usd: num,
    price_mode: z.enum(['plant', 'delivery', 'wholesale']).optional(),
    fulfillment: z.enum(['pickup', 'delivery']).optional(),
  })),
  payments: z.array(z.object({ method: z.string(), currency: z.enum(['USD', 'VES']), amount: num })),
  signature: z.string().optional(),
})

export type Note = z.infer<typeof noteSchema>

export function noteUrl(id: string, signature: string) {
  return `${window.location.origin}/v/${id}?s=${signature}`
}

export const noteNumber = (n: number) => String(n).padStart(6, '0')

/** Text for the wa.me link (no bots: the person sends it from their own WhatsApp). */
export function noteWhatsAppText(note: Note, link: string) {
  const lines = [
    `*${note.company.name}* — Nota de entrega N° ${noteNumber(note.number)}`,
    ...note.items.map((i) => `${formatQty(i.qty)} x ${i.name}${i.fulfillment === 'delivery' ? ' (despacho)' : ''}: ${formatUsd(i.line_total_usd)}`),
    `Total: ${formatUsd(note.total_usd)} (${formatVes(note.total_ves)})`,
    `Ver nota: ${link}`,
    'Documento no fiscal.',
  ]
  return lines.join('\n')
}

export function whatsAppHref(text: string, phone?: string | null) {
  const digits = phone?.replace(/\D/g, '')
  // Venezuelan local numbers (0412...) -> 58412...
  const intl = digits?.startsWith('0') ? `58${digits.slice(1)}` : digits
  return `https://wa.me/${intl ?? ''}?text=${encodeURIComponent(text)}`
}

/**
 * Printable delivery note. Width follows the paper: 58 or 80 mm thermal, or
 * a normal page when saved as PDF.
 */
export function DeliveryNote({ note, link, className }: { note: Note; link?: string; className?: string }) {
  const [qr, setQr] = useState<string | null>(null)

  useEffect(() => {
    if (!link) return
    let alive = true
    QRCode.toString(link, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }).then((svg) => {
      if (alive) setQr(svg)
    })
    return () => {
      alive = false
    }
  }, [link])

  const voided = note.status === 'voided'

  return (
    <article
      className={cn(
        'delivery-note mx-auto w-full max-w-[22rem] rounded-lg border bg-card p-5 text-[13px] leading-snug text-card-foreground',
        className,
      )}
    >
      <header className="text-center">
        <p className="text-base font-semibold">{note.company.legal_name || note.company.name}</p>
        {note.company.tax_id && <p className="font-mono text-xs">RIF {note.company.tax_id}</p>}
        {note.company.address && <p className="text-xs text-muted-foreground">{note.company.address}</p>}
        {note.company.phone && <p className="font-mono text-xs text-muted-foreground">{note.company.phone}</p>}
      </header>

      <div className="my-3 border-t border-dashed" />

      <div className="flex items-baseline justify-between">
        <p className="font-semibold">Nota de entrega</p>
        <p className="font-mono">N° {noteNumber(note.number)}</p>
      </div>
      <p className="font-mono text-xs text-muted-foreground">{formatDateTime(note.created_at, note.timezone)}</p>
      <p className="text-xs text-muted-foreground">
        Atendió: {note.seller}
        {note.customer_name ? ` · Cliente: ${note.customer_name}` : ''}
      </p>

      {voided && (
        <p className="mt-2 rounded border border-destructive/40 px-2 py-1 text-center text-xs font-semibold tracking-wide text-destructive uppercase">
          Anulada
        </p>
      )}

      <div className="my-3 border-t border-dashed" />

      <table className="w-full">
        <tbody>
          {note.items.map((i, idx) => (
            <tr key={idx} className="align-top">
              <td className="py-0.5 pr-2">
                {formatQty(i.qty)} × {i.name}
                {i.price_mode && i.price_mode !== 'plant' && <small> · {PRICE_MODES[i.price_mode]}</small>}
                {i.fulfillment === 'delivery' && <small> · despacho</small>}
              </td>
              <td className="py-0.5 text-right font-mono whitespace-nowrap">{formatUsd(i.line_total_usd)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="my-3 border-t border-dashed" />

      <div className="flex justify-between text-base font-semibold">
        <span>Total</span>
        <span className="font-mono">{formatUsd(note.total_usd)}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-muted-foreground">En bolívares</span>
        <span className="font-mono">{formatVes(note.total_ves)}</span>
      </div>
      <p className="mt-1 font-mono text-xs text-muted-foreground">Tasa {formatRate(note.rate_ves)} Bs/$</p>

      {note.payments.length > 0 && (
        <div className="mt-3 space-y-0.5 text-xs">
          {note.payments.map((p, idx) => (
            <div key={idx} className="flex justify-between">
              <span>{PAYMENT_LABELS[p.method] ?? p.method}</span>
              <span className="font-mono">{p.currency === 'USD' ? formatUsd(p.amount) : formatVes(p.amount)}</span>
            </div>
          ))}
          {(note.change_usd > 0 || note.change_ves > 0) && (
            <div className="flex justify-between">
              <span>Vuelto</span>
              <span className="font-mono">
                {[note.change_usd > 0 && formatUsd(note.change_usd), note.change_ves > 0 && formatVes(note.change_ves)]
                  .filter(Boolean)
                  .join(' + ')}
              </span>
            </div>
          )}
        </div>
      )}

      {qr && (
        <div className="mt-4 flex flex-col items-center gap-1">
          <div className="size-28 rounded bg-white p-1.5 [&_svg]:size-full" aria-label="Código QR para verificar la nota" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="text-[11px] text-muted-foreground">Escanea para verificar</p>
        </div>
      )}

      <p className="mt-4 text-center text-xs font-semibold tracking-wide uppercase">Documento no fiscal</p>
      <p className="mt-1.5 flex items-center justify-center gap-1.5 text-[10px] text-muted-foreground">
        <span>Con tecnología</span>
        <LlenappWordmark size="sm" mono className="text-foreground" />
      </p>
    </article>
  )
}
