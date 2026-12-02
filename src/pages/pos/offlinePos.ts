import type { CurrentRate, Product } from '@/lib/queries'
import type { Method } from './payment'

/**
 * A sale made without internet, kept on this device until the server has it.
 * It is only removed after the server confirms it (or an owner discards it).
 */
export type QueuedSale = {
  saleId: string
  tenantId: string
  /** When it was sold (device time). */
  createdAt: string
  sellerName: string
  posToken: string | null
  registerId: string | null
  /** Shift that was open on this device (sales made before this field existed have none). */
  shiftId?: string | null
  /** 'failed': the server rejected it; it waits for a person instead of blocking the others. */
  status?: 'pending' | 'failed'
  error?: string
  attempts?: number
  rateVes: number
  rateDate: string
  totalUsd: number
  totalVes: number
  items: { product_id: string; name: string; qty: number; unit_price_usd: number; line_total_usd: number }[]
  payments: { method: Method; amount: number; reference?: string }[]
  changeUsd: number
  changeVes: number
  customerName?: string
  customerPhone?: string
}

const SNAPSHOT_PREFIX = 'llenapp-pos-snapshot:'
const SHIFT_PREFIX = 'llenapp-pos-shift:'
const QUEUE_PREFIX = 'llenapp-pos-queue:'

export type CachedRegister = { id: string; name: string }
export type CachedShift = {
  id: string
  register_id: string
  opened_at: string
  opened_by: string
  opening_usd: number
  opening_ves: number
}

export function saveShiftSnapshot(
  tenantId: string,
  data: { registers?: CachedRegister[]; shift?: CachedShift | null },
) {
  try {
    const key = `${SHIFT_PREFIX}${tenantId}`
    const prev = readShiftSnapshot(tenantId)
    localStorage.setItem(
      key,
      JSON.stringify({
        registers: data.registers ?? prev?.registers ?? [],
        shift: data.shift !== undefined ? data.shift : (prev?.shift ?? null),
        savedAt: new Date().toISOString(),
      }),
    )
  } catch {
    // Ignore storage limits
  }
}

export function readShiftSnapshot(
  tenantId: string,
): { registers: CachedRegister[]; shift: CachedShift | null } | null {
  try {
    const raw = localStorage.getItem(`${SHIFT_PREFIX}${tenantId}`)
    if (!raw) return null
    return JSON.parse(raw) as { registers: CachedRegister[]; shift: CachedShift | null }
  } catch {
    return null
  }
}

export function savePosSnapshot(tenantId: string, data: { products?: Product[]; rate?: CurrentRate | null }) {
  try {
    const key = `${SNAPSHOT_PREFIX}${tenantId}`
    const prev = readPosSnapshot(tenantId)
    localStorage.setItem(
      key,
      JSON.stringify({
        products: data.products ?? prev?.products ?? [],
        rate: data.rate !== undefined ? data.rate : (prev?.rate ?? null),
        savedAt: new Date().toISOString(),
      }),
    )
  } catch {
    // Ignore storage limits
  }
}

export function readPosSnapshot(tenantId: string): { products: Product[]; rate: CurrentRate | null } | null {
  try {
    const raw = localStorage.getItem(`${SNAPSHOT_PREFIX}${tenantId}`)
    if (!raw) return null
    return JSON.parse(raw) as { products: Product[]; rate: CurrentRate | null }
  } catch {
    return null
  }
}

export function readOfflineQueue(tenantId: string): QueuedSale[] {
  try {
    const raw = localStorage.getItem(`${QUEUE_PREFIX}${tenantId}`)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as QueuedSale[]) : []
  } catch {
    return []
  }
}

/** Writes the queue and reads it back: true only if it is really stored. */
function writeQueue(tenantId: string, list: QueuedSale[]): boolean {
  const key = `${QUEUE_PREFIX}${tenantId}`
  try {
    if (list.length === 0) {
      localStorage.removeItem(key)
      return localStorage.getItem(key) === null
    }
    const raw = JSON.stringify(list)
    localStorage.setItem(key, raw)
    return localStorage.getItem(key) === raw
  } catch {
    return false
  }
}

/** Adds a sale. Returns the new queue, or null when this device could not store it. */
export function enqueueOfflineSale(sale: QueuedSale): QueuedSale[] | null {
  const current = readOfflineQueue(sale.tenantId)
  if (current.some((x) => x.saleId === sale.saleId)) return current
  const next = [...current, { ...sale, status: 'pending' as const }]
  return writeQueue(sale.tenantId, next) ? next : null
}

export function removeQueuedSale(tenantId: string, saleId: string): QueuedSale[] {
  const next = readOfflineQueue(tenantId).filter((x) => x.saleId !== saleId)
  writeQueue(tenantId, next)
  return next
}

export function updateQueuedSale(tenantId: string, saleId: string, patch: Partial<QueuedSale>): QueuedSale[] {
  const next = readOfflineQueue(tenantId).map((x) => (x.saleId === saleId ? { ...x, ...patch } : x))
  writeQueue(tenantId, next)
  return next
}

export const isFailed = (s: QueuedSale) => s.status === 'failed'
