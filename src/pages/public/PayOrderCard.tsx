import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Check, Copy, Loader2, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ErrorText, Field, Select } from '@/components/Field'
import { formatUsd, formatVes, parseAmount, round2 } from '@/lib/format'
import { reportPayment, type CompanyPayments } from '@/lib/orders'

function CopyLine({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex items-center justify-between gap-2 py-1.5">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="truncate font-mono text-sm">{value}</p>
      </div>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Copiar ${label}`}
        onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(true))}>
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  )
}

/**
 * Where to pay + "Ya pagué" form (amount, reference, photo of the receipt).
 * The proof goes to a private folder only the business can see.
 */
export function PayOrderCard({
  orderId,
  signature,
  totalUsd,
  rate,
  payments,
  onReported,
}: {
  orderId: string
  signature: string
  totalUsd: number
  rate: number | null | undefined
  payments: CompanyPayments
  onReported: () => void
}) {
  const totalVes = rate ? round2(totalUsd * rate) : null
  const hasMobile = !!(payments.mobile_phone && payments.mobile_bank)
  const [method, setMethod] = useState<'mobile_payment' | 'usdt'>(hasMobile || !payments.binance ? 'mobile_payment' : 'usdt')
  const [amount, setAmount] = useState(totalVes ? String(totalVes).replace('.', ',') : '')
  const [reference, setReference] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)

  const send = useMutation({
    mutationFn: () => reportPayment({ orderId, signature, method, amount, reference: reference.trim(), file }),
    onSuccess: onReported,
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const n = parseAmount(amount)
    if (!Number.isFinite(n) || n <= 0) return setError('Escribe el monto que pagaste.')
    if (!reference.trim() && !file) return setError('Escribe la referencia o sube la foto del comprobante.')
    const ref = reference.trim()
    if (method === 'mobile_payment' && ref && !/^[0-9]{4,20}$/.test(ref)) return setError('La referencia del pago móvil lleva solo números (mínimo 4).')
    if (method === 'usdt' && ref && !/^[0-9A-Za-z-]{4,30}$/.test(ref)) return setError('La referencia solo lleva números o letras (mínimo 4).')
    if (file && file.size > 5 * 1024 * 1024) return setError('La foto pesa más de 5 MB. Envía una captura de pantalla.')
    setError(null)
    send.mutate()
  }

  const setMethodAndAmount = (m: 'mobile_payment' | 'usdt') => {
    setMethod(m)
    setAmount(m === 'usdt' ? String(totalUsd).replace('.', ',') : totalVes ? String(totalVes).replace('.', ',') : '')
  }

  return (
    <section className="rounded-lg border bg-card p-4">
      <h2 className="text-sm font-semibold">¿Quieres pagar antes de que llegue?</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        También puedes pagar al recibir. Si pagas ahora, envíanos el comprobante aquí.
      </p>

      {(hasMobile || payments.binance) && (
        <div className="mt-3 divide-y rounded-md border px-3">
          {hasMobile && (
            <>
              <CopyLine label="Pago móvil · banco" value={payments.mobile_bank!} />
              <CopyLine label="Teléfono" value={payments.mobile_phone!} />
              {payments.mobile_id && <CopyLine label="Cédula o RIF" value={payments.mobile_id} />}
            </>
          )}
          {payments.binance && <CopyLine label="Binance (USDT)" value={payments.binance} />}
        </div>
      )}
      <p className="mt-2 font-mono text-sm">
        A pagar: {totalVes ? formatVes(totalVes) : ''} {totalVes ? '·' : ''} {formatUsd(totalUsd)}
      </p>

      <form onSubmit={onSubmit} noValidate className="mt-4 space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field id="pay-method" label="Cómo pagaste">
            <Select id="pay-method" value={method} onChange={(e) => setMethodAndAmount(e.target.value as 'mobile_payment' | 'usdt')}>
              <option value="mobile_payment">Pago móvil (Bs)</option>
              <option value="usdt">USDT</option>
            </Select>
          </Field>
          <Field id="pay-amount" label={method === 'usdt' ? 'Monto (USDT)' : 'Monto (Bs)'}>
            <Input id="pay-amount" inputMode="decimal" className="font-mono" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
        </div>
        <Field id="pay-ref" label="Referencia" hint="Los últimos dígitos que salen en tu banco">
          <Input id="pay-ref" inputMode="numeric" className="font-mono" value={reference} onChange={(e) => setReference(e.target.value.replace(/\s/g, '').slice(0, 30))} />
        </Field>
        <label className="flex cursor-pointer items-center gap-3 rounded-md border border-dashed px-3 py-3 text-sm hover:bg-secondary">
          <Upload className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1 truncate">{file ? file.name : 'Subir foto o captura del comprobante (opcional)'}</span>
          <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
        <ErrorText>{error ?? (send.isError ? (send.error as Error).message : null)}</ErrorText>
        <Button type="submit" className="w-full" disabled={send.isPending}>
          {send.isPending && <Loader2 className="animate-spin" aria-hidden />}
          Ya pagué, enviar comprobante
        </Button>
      </form>
    </section>
  )
}
