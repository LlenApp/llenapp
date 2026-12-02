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

/** Most the handed-out change may differ from what is owed (same limit as the server). */
export const MAX_CHANGE_ROUNDING_USD = 0.5

/**
 * Difference between the change handed out and the change owed, in USD
 * (positive = the plant gave more). Below one cent it counts as exact.
 */
export function changeRounding(excessUsd: number, changeUsd: number, changeVes: number, rate: number) {
  const diff = round2(changeUsd) + round2(changeVes) / rate - excessUsd
  return Math.abs(diff) <= 0.01 ? 0 : diff
}

/** Bs amounts a cashier can actually hand out: the owed amount rounded up to 5, 10, 50 and 100. */
export function roundedVesOptions(ves: number, rate: number) {
  if (ves <= 0) return []
  const options = new Set<number>()
  for (const step of [5, 10, 50, 100]) {
    const up = Math.ceil(ves / step) * step
    if (up > ves + 0.009 && (up - ves) / rate <= MAX_CHANGE_ROUNDING_USD) options.add(up)
  }
  return [...options].sort((a, b) => a - b)
}
