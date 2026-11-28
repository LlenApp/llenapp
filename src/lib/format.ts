// Venezuelan number formatting: 1.234,56
const usdFormat = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const vesFormat = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const rateFormat = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })
const litersFormat = new Intl.NumberFormat('es-VE', { maximumFractionDigits: 1 })
const qtyFormat = new Intl.NumberFormat('es-VE', { maximumFractionDigits: 3 })

// The sign goes before the currency: -$2,00 and -Bs 5,00 (never "-$0,00").
const sign = (n: number) => (n < 0 && Math.abs(n) >= 0.005 ? '-' : '')
export const formatUsd = (n: number) => `${sign(n)}$${usdFormat.format(Math.abs(n))}`
export const formatVes = (n: number) => `${sign(n)}Bs ${vesFormat.format(Math.abs(n))}`
export const formatRate = (n: number) => rateFormat.format(n)
export const formatLiters = (n: number) => `${litersFormat.format(n)} L`
export const formatQty = (n: number) => qtyFormat.format(n)

export function formatTime(iso: string, timeZone = 'America/Caracas') {
  return new Intl.DateTimeFormat('es-VE', { hour: 'numeric', minute: '2-digit', timeZone }).format(new Date(iso))
}

export function formatDateTime(iso: string, timeZone = 'America/Caracas') {
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(new Date(iso))
}

export function formatDate(isoDate: string) {
  // isoDate is a plain YYYY-MM-DD (no time zone shift)
  const [y, m, d] = isoDate.split('-')
  return `${d}/${m}/${y}`
}

/** Parses what a person types: "1.234,5", "1234.5", "12,5" -> number (NaN if invalid). */
export function parseAmount(text: string): number {
  const t = text.trim().replace(/\s/g, '')
  if (!t) return NaN
  if (t.includes(',')) return Number(t.replace(/\./g, '').replace(',', '.'))
  return Number(t)
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100

/** Today in Caracas as YYYY-MM-DD. */
export function todayInCaracas() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date())
}

/**
 * True when the active exchange rate is older than the official BCV business
 * day in force (on weekends, Friday's rate legally governs Saturday & Sunday).
 */
export function isRateStale(rateDate: string, today = todayInCaracas()): boolean {
  if (rateDate >= today) return false
  const d = new Date(`${today}T12:00:00Z`)
  const dow = d.getUTCDay()
  if (dow === 6 || dow === 0) {
    d.setUTCDate(d.getUTCDate() - (dow === 6 ? 1 : 2))
    const friday = d.toISOString().slice(0, 10)
    return rateDate < friday
  }
  return true
}

export const PAYMENT_LABELS: Record<string, string> = {
  card: 'Punto',
  mobile_payment: 'Pago móvil',
  cash_ves: 'Efectivo Bs',
  cash_usd: 'Efectivo $',
  usdt: 'USDT',
}
