import type { CurrentRate, Product } from '@/lib/queries'
import type { Method } from './payment'

export type QueuedSale = {
  saleId: string
  tenantId: string
  createdAt: string
  sellerName: string
  posToken: string | null
  registerId: string | null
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
const QUEUE_PREFIX = 'llenapp-pos-queue:'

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

export function enqueueOfflineSale(sale: QueuedSale): QueuedSale[] {
  const current = readOfflineQueue(sale.tenantId)
  const next = current.some((x) => x.saleId === sale.saleId) ? current : [...current, sale]
  try {
    localStorage.setItem(`${QUEUE_PREFIX}${sale.tenantId}`, JSON.stringify(next))
  } catch {
    // Ignore
  }
  return next
}

export function removeQueuedSale(tenantId: string, saleId: string): QueuedSale[] {
  const next = readOfflineQueue(tenantId).filter((x) => x.saleId !== saleId)
  try {
    if (next.length === 0) localStorage.removeItem(`${QUEUE_PREFIX}${tenantId}`)
    else localStorage.setItem(`${QUEUE_PREFIX}${tenantId}`, JSON.stringify(next))
  } catch {
    // Ignore
  }
  return next
}
