import { useEffect, useMemo, useRef, useState } from 'react'
import { Banknote, Coins, CreditCard, Delete, DollarSign, Loader2, Smartphone, UserRound, X, type LucideIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { formatRate, formatUsd, formatVes, parseAmount, round2 } from '@/lib/format'
import { cn } from '@/lib/utils'
import {
  changeRounding,
  currencyOf,
  MAX_CHANGE_ROUNDING_USD,
  METHODS,
  roundedVesOptions,
  splitChange,
  suggestedAmount,
  summarize,
  type Method,
  type PaymentRow,
} from './payment'

const METHOD_ICONS: Record<Method, LucideIcon> = {
  mobile_payment: Smartphone,
  card: CreditCard,
  cash_ves: Banknote,
  cash_usd: DollarSign,
  usdt: Coins,
}

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫']

export type PaymentResult = {
  payments: { method: Method; amount: number; reference?: string }[]
  changeUsd: number
  changeVes: number
  customerName?: string
  customerPhone?: string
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
  const [changeVesText, setChangeVesText] = useState<string | null>(null)
  const [activeRow, setActiveRow] = useState<number | null>(null)
  const freshRow = useRef<number | null>(null)
  const [showCustomer, setShowCustomer] = useState(false)
  const [customerPhone, setCustomerPhone] = useState('')
  const [customerName, setCustomerName] = useState('')
  const amountRefs = useRef(new Map<number, HTMLInputElement>())

  const summary = useMemo(() => summarize(rows, totalUsd, rate), [rows, totalUsd, rate])

  // Default change: dollars when the customer paid in dollar bills, otherwise Bs.
  const paidCashUsd = rows.some((r) => r.method === 'cash_usd')
  const changeUsdWanted =
    changeUsdText !== null ? parseAmount(changeUsdText) || 0 : paidCashUsd ? Math.floor(summary.excessUsd) : 0
  const owedChange = splitChange(summary.excessUsd, changeUsdWanted, rate)
  // The cashier may hand out a round Bs amount (Bs 100 instead of Bs 98,78).
  const changeVesTyped = changeVesText !== null && summary.excessUsd > 0 ? parseAmount(changeVesText) : null
  const change = {
    usd: owedChange.usd,
    ves: changeVesTyped !== null && Number.isFinite(changeVesTyped) && changeVesTyped >= 0 ? round2(changeVesTyped) : owedChange.ves,
  }
  const rounding = changeRounding(summary.excessUsd, change.usd, change.ves, rate)
  const diffVes = round2(change.ves - owedChange.ves)
  const vesOptions = roundedVesOptions(owedChange.ves, rate)

  const rawDigits = customerPhone.replace(/\D/g, '')
  const normalizedPhone = rawDigits.startsWith('0') ? `58${rawDigits.slice(1)}` : rawDigits.length === 10 && rawDigits.startsWith('4') ? `58${rawDigits}` : rawDigits
  const invalidPhone = rawDigits.length > 0 && !/^584(12|14|16|24|26|22)\d{7}$/.test(normalizedPhone)

  const problems: string[] = []
  if (rows.length === 0) problems.push('Elige cómo paga el cliente.')
  if (summary.invalidAmount) problems.push('Revisa los montos.')
  if (summary.remainingUsd > 0) problems.push(`Falta ${formatUsd(summary.remainingUsd)} (${formatVes(round2(summary.remainingUsd * rate))}).`)
  if (summary.missingReference) problems.push('Escribe la referencia del pago móvil.')
  if (summary.excessUsd > 0 && !summary.hasCash) problems.push('Solo se da vuelto cuando pagan en efectivo.')
  if (changeVesTyped !== null && (!Number.isFinite(changeVesTyped) || changeVesTyped < 0)) problems.push('Revisa el vuelto en bolívares.')
  else if (Math.abs(rounding) > MAX_CHANGE_ROUNDING_USD)
    problems.push(`El vuelto en Bs no puede alejarse más de ${formatVes(round2(MAX_CHANGE_ROUNDING_USD * rate))} de lo que corresponde.`)
  if (invalidPhone) problems.push('El celular del cliente no es válido (ej: 0412 123 4567).')
  const canConfirm = problems.length === 0 && !busy

  function addMethod(method: Method) {
    const id = nextId.current++
    setChangeVesText(null)
    setActiveRow(id)
    // The first keypad press replaces the suggested amount instead of appending to it.
    freshRow.current = id
    setRows((current) => [
      ...current,
      { id, method, amount: suggestedAmount(method, summarize(current, totalUsd, rate).remainingUsd, rate), reference: '' },
    ])
    requestAnimationFrame(() => amountRefs.current.get(id)?.select())
  }

  /** On-screen keypad for touch counters: edits the amount of the selected payment row. */
  function press(key: string) {
    const row = rows.find((r) => r.id === activeRow)
    if (!row) return
    const fresh = freshRow.current === row.id
    freshRow.current = null
    let next = fresh && key !== '⌫' ? '' : row.amount
    if (key === '⌫') next = fresh ? '' : next.slice(0, -1)
    else if (key === ',') next = next.includes(',') ? next : `${next || '0'},`
    else if (/^\d$/.test(key)) {
      const decimals = next.split(',')[1]
      if (decimals !== undefined && decimals.length >= 2) return
      next = next === '0' ? key : next + key
    }
    update(row.id, { amount: next })
  }

  function update(id: number, patch: Partial<PaymentRow>) {
    if (patch.amount !== undefined) setChangeVesText(null)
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
      customerName: customerName.trim() || undefined,
      customerPhone: normalizedPhone || undefined,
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
          Volver <kbd className="text-xs text-muted-foreground">Esc</kbd>
        </Button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
          {METHODS.map((m) => {
            const Icon = METHOD_ICONS[m.method]
            const used = rows.some((r) => r.method === m.method)
            return (
              <button
                key={m.method}
                type="button"
                onClick={() => addMethod(m.method)}
                className={cn(
                  'relative flex h-14 flex-col items-center justify-center gap-1 rounded-xl border bg-card px-1 text-[12px] font-semibold transition-colors hover:border-primary/50 active:scale-[0.98]',
                  used && 'border-primary bg-primary text-primary-foreground hover:border-primary',
                )}
              >
                <Icon className={cn('size-[18px]', used ? 'text-primary-foreground' : 'text-muted-foreground')} strokeWidth={1.9} aria-hidden />
                <span className="leading-none whitespace-nowrap">{m.label}</span>
                <kbd className={cn('absolute top-0.5 right-1 font-mono text-[9px]', used ? 'text-primary-foreground/70' : 'text-muted-foreground')}>{m.key}</kbd>
              </button>
            )
          })}
        </div>

        {rows.length > 0 && (
          <ul className="space-y-2">
            {rows.map((r) => {
              const meta = METHODS.find((m) => m.method === r.method)!
              const isUsd = currencyOf(r.method) === 'USD'
              return (
                <li key={r.id} className={cn('rounded-xl border bg-card p-3 transition-colors', activeRow === r.id && 'border-primary')}>
                  <div className="flex items-center gap-2">
                    <span className="w-28 shrink-0 text-sm font-semibold">{meta.label}</span>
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
                        onFocus={() => setActiveRow(r.id)}
                        onChange={(e) => {
                          freshRow.current = null
                          update(r.id, { amount: e.target.value })
                        }}
                        className="h-11 pl-8 text-right font-mono text-lg font-semibold"
                      />
                    </div>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Quitar ${meta.label}`}
                      onClick={() => {
                        setChangeVesText(null)
                        setRows((cur) => cur.filter((x) => x.id !== r.id))
                      }}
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
                      className="mt-2"
                    />
                  )}
                </li>
              )
            })}
          </ul>
        )}

        {rows.some((r) => r.id === activeRow) && (
          <div className="grid grid-cols-3 gap-1.5" aria-label="Teclado numérico">
            {KEYPAD.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => press(k)}
                aria-label={k === '⌫' ? 'Borrar' : k === ',' ? 'Coma decimal' : k}
                className="flex h-10 items-center justify-center rounded-xl border bg-card font-mono text-lg font-semibold transition-colors hover:bg-secondary active:scale-[0.97]"
              >
                {k === '⌫' ? <Delete className="size-5" aria-hidden /> : k}
              </button>
            ))}
          </div>
        )}

        {summary.excessUsd > 0 && summary.hasCash && (
          <div className="space-y-2 rounded-md border bg-card p-3">
            <p className="flex items-baseline justify-between text-sm font-semibold">
              <span>Vuelto</span>
              <span className="tabular-nums">{formatUsd(summary.excessUsd)}</span>
            </p>
            <div className="flex items-center gap-2">
              <label htmlFor="change-usd" className="w-28 shrink-0 text-sm text-muted-foreground">
                En dólares
              </label>
              <Input
                id="change-usd"
                inputMode="decimal"
                value={changeUsdText ?? String(change.usd).replace('.', ',')}
                onChange={(e) => {
                  setChangeUsdText(e.target.value)
                  setChangeVesText(null)
                }}
                className="h-9 text-right"
              />
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="change-ves" className="w-28 shrink-0 text-sm text-muted-foreground">
                En bolívares
              </label>
              <Input
                id="change-ves"
                inputMode="decimal"
                value={changeVesText ?? owedChange.ves.toFixed(2).replace('.', ',')}
                onChange={(e) => setChangeVesText(e.target.value)}
                onFocus={(e) => e.target.select()}
                className="h-9 text-right"
              />
            </div>
            {owedChange.ves > 0 && (
              <div>
                <p className="mb-1.5 text-xs text-muted-foreground">Entregar en billetes</p>
                <div className="grid grid-cols-3 gap-2">
                  {[{ label: 'Exacto', value: null as number | null }, ...vesOptions.slice(0, 2).map((v) => ({ label: `Bs ${v}`, value: v }))].map((o) => {
                    const selected = o.value === null ? changeVesText === null : change.ves === o.value
                    return (
                      <button
                        key={o.label}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setChangeVesText(o.value === null ? null : o.value.toFixed(2).replace('.', ','))}
                        className={cn(
                          'h-12 rounded-xl border text-sm font-bold tabular-nums transition-colors',
                          selected
                            ? 'border-primary bg-primary text-primary-foreground shadow-[inset_0_-2px_0_rgb(0_0_0/0.2)]'
                            : 'bg-background hover:border-primary/50',
                        )}
                      >
                        {o.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            {diffVes !== 0 && Math.abs(rounding) <= MAX_CHANGE_ROUNDING_USD && (
              <p className="text-xs text-muted-foreground">
                Corresponden {formatVes(owedChange.ves)}.{' '}
                {diffVes > 0
                  ? `Entregas ${formatVes(diffVes)} de más (queda registrado).`
                  : `Entregas ${formatVes(-diffVes)} de menos (queda registrado).`}
              </p>
            )}
          </div>
        )}

        <div>
          {!showCustomer ? (
            <Button type="button" variant="ghost" size="sm" className="w-full justify-start text-muted-foreground" onClick={() => setShowCustomer(true)}>
              <UserRound aria-hidden /> Asociar cliente a la nota (opcional)
            </Button>
          ) : (
            <div className="space-y-2 rounded-md border bg-card p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground">Cliente (opcional)</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Quitar cliente"
                  onClick={() => {
                    setCustomerPhone('')
                    setCustomerName('')
                    setShowCustomer(false)
                  }}
                >
                  <X />
                </Button>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  inputMode="tel"
                  placeholder="Celular (0412...)"
                  aria-label="Celular del cliente"
                  className="h-9 tabular-nums"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                />
                <Input
                  placeholder="Nombre"
                  aria-label="Nombre del cliente"
                  className="h-9"
                  maxLength={80}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-3 border-t bg-card p-4">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <span className="block text-[12px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">Total</span>
            <span className="font-display text-4xl leading-none font-extrabold tracking-tight tabular-nums">{formatUsd(totalUsd)}</span>
          </div>
          {rows.length > 0 && !summary.invalidAmount && (
            summary.remainingUsd > 0
              ? <Badge variant="warning" className="mb-1">Falta {formatUsd(summary.remainingUsd)}</Badge>
              : summary.excessUsd > 0
                ? <Badge variant="info" className="mb-1">Vuelto {formatUsd(summary.excessUsd)}</Badge>
                : <Badge variant="success" className="mb-1">Completo</Badge>
          )}
        </div>
        <div className="flex items-baseline justify-between text-sm">
          <span className="text-muted-foreground">Tasa {formatRate(rate)}</span>
          <span className="tabular-nums">{formatVes(round2(totalUsd * rate))}</span>
        </div>
        {(error || problems.length > 0) && (
          <p role="alert" className={cn('text-sm', error ? 'text-destructive' : 'text-muted-foreground')}>
            {error ?? problems[0]}
          </p>
        )}
        <Button size="pos" className="bg-corriente h-14 w-full rounded-full text-white hover:bg-transparent hover:brightness-110 disabled:bg-none" disabled={!canConfirm} onClick={confirm}>
          {busy && <Loader2 className="animate-spin" aria-hidden />}
          Confirmar venta
          <kbd className="text-xs opacity-70">Enter</kbd>
        </Button>
      </div>
    </div>
  )
}
