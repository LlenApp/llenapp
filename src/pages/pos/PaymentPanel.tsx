import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatRate, formatUsd, formatVes, parseAmount, round2 } from '@/lib/format'
import { cn } from '@/lib/utils'
import { currencyOf, METHODS, splitChange, suggestedAmount, summarize, type Method, type PaymentRow } from './payment'

export type PaymentResult = {
  payments: { method: Method; amount: number; reference?: string }[]
  changeUsd: number
  changeVes: number
}

/**
 * Payment step. Keys: 1–5 add a method, Enter charges, Esc goes back.
 * The amount of a new method is prefilled with what is still missing.
 */
export function PaymentPanel({
  totalUsd,
  rate,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  totalUsd: number
  rate: number
  busy: boolean
  error: string | null
  onConfirm: (r: PaymentResult) => void
  onCancel: () => void
}) {
  const nextId = useRef(1)
  const [rows, setRows] = useState<PaymentRow[]>([])
  const [changeUsdText, setChangeUsdText] = useState<string | null>(null)
  const amountRefs = useRef(new Map<number, HTMLInputElement>())

  const summary = useMemo(() => summarize(rows, totalUsd, rate), [rows, totalUsd, rate])

  // Default change: dollars when the customer paid in dollar bills, otherwise Bs.
  const paidCashUsd = rows.some((r) => r.method === 'cash_usd')
  const changeUsdWanted =
    changeUsdText !== null ? parseAmount(changeUsdText) || 0 : paidCashUsd ? Math.floor(summary.excessUsd) : 0
  const change = splitChange(summary.excessUsd, changeUsdWanted, rate)

  const problems: string[] = []
  if (rows.length === 0) problems.push('Elige cómo paga el cliente.')
  if (summary.invalidAmount) problems.push('Revisa los montos.')
  if (summary.remainingUsd > 0) problems.push(`Falta ${formatUsd(summary.remainingUsd)} (${formatVes(round2(summary.remainingUsd * rate))}).`)
  if (summary.missingReference) problems.push('Escribe la referencia del pago móvil.')
  if (summary.excessUsd > 0 && !summary.hasCash) problems.push('Solo se da vuelto cuando pagan en efectivo.')
  const canConfirm = problems.length === 0 && !busy

  function addMethod(method: Method) {
    const id = nextId.current++
    setRows((current) => [
      ...current,
      { id, method, amount: suggestedAmount(method, summarize(current, totalUsd, rate).remainingUsd, rate), reference: '' },
    ])
    requestAnimationFrame(() => amountRefs.current.get(id)?.select())
  }

  function update(id: number, patch: Partial<PaymentRow>) {
    setRows((current) => current.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  }

  function confirm() {
    if (!canConfirm) return
    onConfirm({
      payments: rows.map((r) => ({
        method: r.method,
        amount: round2(parseAmount(r.amount)),
        reference: r.method === 'mobile_payment' ? r.reference.trim() : undefined,
      })),
      changeUsd: change.usd,
      changeVes: change.ves,
    })
  }

  const confirmRef = useRef(confirm)
  confirmRef.current = confirm
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const typing = e.target instanceof HTMLInputElement
      if (e.key === 'Enter') {
        e.preventDefault()
        confirmRef.current()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        onCancel()
      } else if (!typing && /^[1-5]$/.test(e.key)) {
        e.preventDefault()
        addMethod(METHODS[Number(e.key) - 1].method)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onCancel])

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <h2 className="font-semibold">Cobrar</h2>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Volver <kbd className="font-mono text-xs text-muted-foreground">Esc</kbd>
        </Button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {METHODS.map((m) => (
            <Button key={m.method} variant="outline" className="h-12 justify-between" onClick={() => addMethod(m.method)}>
              {m.label}
              <kbd className="font-mono text-xs text-muted-foreground">{m.key}</kbd>
            </Button>
          ))}
        </div>

        {rows.length > 0 && (
          <ul className="space-y-2">
            {rows.map((r) => {
              const meta = METHODS.find((m) => m.method === r.method)!
              const isUsd = currencyOf(r.method) === 'USD'
              return (
                <li key={r.id} className="rounded-md border bg-card p-3">
                  <div className="flex items-center gap-2">
                    <span className="w-28 shrink-0 text-sm font-medium">{meta.label}</span>
                    <div className="relative flex-1">
                      <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-muted-foreground">
                        {isUsd ? '$' : 'Bs'}
                      </span>
                      <Input
                        ref={(el) => {
                          if (el) amountRefs.current.set(r.id, el)
                          else amountRefs.current.delete(r.id)
                        }}
                        inputMode="decimal"
                        aria-label={`Monto ${meta.label}`}
                        value={r.amount}
                        onChange={(e) => update(r.id, { amount: e.target.value })}
                        className="h-10 pl-8 text-right font-mono text-base"
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Quitar ${meta.label}`}
                      onClick={() => setRows((cur) => cur.filter((x) => x.id !== r.id))}
                    >
                      <X />
                    </Button>
                  </div>
                  {r.method === 'mobile_payment' && (
                    <Input
                      inputMode="numeric"
                      placeholder="Referencia (últimos dígitos)"
                      aria-label="Referencia del pago móvil"
                      value={r.reference}
                      onChange={(e) => update(r.id, { reference: e.target.value.replace(/\D/g, '').slice(0, 20) })}
                      className="mt-2 font-mono"
                    />
                  )}
                </li>
              )
            })}
          </ul>
        )}

        {summary.excessUsd > 0 && summary.hasCash && (
          <div className="rounded-md border bg-card p-3">
            <p className="text-sm font-medium">Vuelto: {formatUsd(summary.excessUsd)}</p>
            <div className="mt-2 flex items-center gap-2">
              <label htmlFor="change-usd" className="w-28 shrink-0 text-sm text-muted-foreground">
                En dólares
              </label>
              <Input
                id="change-usd"
                inputMode="decimal"
                value={changeUsdText ?? String(change.usd).replace('.', ',')}
                onChange={(e) => setChangeUsdText(e.target.value)}
                className="h-9 text-right font-mono"
              />
            </div>
            <p className="mt-2 flex justify-between text-sm">
              <span className="text-muted-foreground">En bolívares</span>
              <span className="font-mono">{formatVes(change.ves)}</span>
            </p>
          </div>
        )}
      </div>

      <div className="space-y-3 border-t bg-card p-4">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">Total</span>
          <span className="font-mono text-2xl font-semibold">{formatUsd(totalUsd)}</span>
        </div>
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-mono text-muted-foreground">Tasa {formatRate(rate)}</span>
          <span className="font-mono">{formatVes(round2(totalUsd * rate))}</span>
        </div>
        {(error || problems.length > 0) && (
          <p role="alert" className={cn('text-sm', error ? 'text-destructive' : 'text-muted-foreground')}>
            {error ?? problems[0]}
          </p>
        )}
        <Button size="pos" className="h-14 w-full" disabled={!canConfirm} onClick={confirm}>
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          Confirmar venta
          <kbd className="font-mono text-xs opacity-70">Enter</kbd>
        </Button>
      </div>
    </div>
  )
}
