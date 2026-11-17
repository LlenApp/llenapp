import { parseAmount, round2 } from '@/lib/format'

export type Method = 'card' | 'mobile_payment' | 'cash_ves' | 'cash_usd' | 'usdt'

export const METHODS: { method: Method; label: string; currency: 'USD' | 'VES'; key: string }[] = [
  { method: 'mobile_payment', label: 'Pago móvil', currency: 'VES', key: '1' },
  { method: 'card', label: 'Punto', currency: 'VES', key: '2' },
  { method: 'cash_ves', label: 'Efectivo Bs', currency: 'VES', key: '3' },
  { method: 'cash_usd', label: 'Efectivo $', currency: 'USD', key: '4' },
  { method: 'usdt', label: 'USDT', currency: 'USD', key: '5' },
]

export const currencyOf = (m: Method) => (m === 'cash_usd' || m === 'usdt' ? 'USD' : 'VES')

export type PaymentRow = { id: number; method: Method; amount: string; reference: string }

export type PaymentSummary = {
  paidUsd: number
  remainingUsd: number
  excessUsd: number
  hasCash: boolean
  missingReference: boolean
  invalidAmount: boolean
}

/** Mirrors the checks done by create_sale so the cashier sees problems before sending. */
export function summarize(rows: PaymentRow[], totalUsd: number, rate: number): PaymentSummary {
  let paidUsd = 0
  let invalidAmount = false
  for (const r of rows) {
    const n = parseAmount(r.amount)
    if (!Number.isFinite(n) || n <= 0) {
      invalidAmount = true
      continue
    }
    paidUsd += currencyOf(r.method) === 'USD' ? round2(n) : round2(n) / rate
  }
  const diff = paidUsd - totalUsd
  return {
    paidUsd,
    remainingUsd: diff < -0.005 ? -diff : 0,
    excessUsd: diff > 0.005 ? diff : 0,
    hasCash: rows.some((r) => r.method === 'cash_usd' || r.method === 'cash_ves'),
    missingReference: rows.some((r) => r.method === 'mobile_payment' && !/^[0-9]{4,20}$/.test(r.reference.trim())),
    invalidAmount,
  }
}

/** Amount to prefill for a new payment row: whatever is still missing, in that currency. */
export function suggestedAmount(method: Method, remainingUsd: number, rate: number) {
  if (remainingUsd <= 0) return ''
  const value = currencyOf(method) === 'USD' ? Math.ceil(remainingUsd * 100) / 100 : Math.ceil(remainingUsd * rate * 100) / 100
  return value.toFixed(2).replace('.', ',')
}

/**
 * Splits the change: `changeUsd` in dollars (whole bills, chosen by the cashier),
 * the rest in bolívares at the frozen rate.
 */
export function splitChange(excessUsd: number, changeUsd: number, rate: number) {
  const usd = Math.min(Math.max(round2(changeUsd), 0), round2(excessUsd))
  const ves = round2(Math.max(excessUsd - usd, 0) * rate)
  return { usd, ves }
}
