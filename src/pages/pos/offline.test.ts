import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isNetworkError } from '@/lib/errors'
import { enqueueOfflineSale, isFailed, readOfflineQueue, removeQueuedSale, updateQueuedSale, type QueuedSale } from './offlinePos'
import { forgetPins, rememberPin, unlockOffline } from './pinCache'

/** Minimal localStorage for Node; `full` simulates a device that cannot store more. */
function fakeStorage() {
  const data = new Map<string, string>()
  const store = {
    full: false,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (store.full) throw new DOMException('QuotaExceededError')
      data.set(k, v)
    },
    removeItem: (k: string) => void data.delete(k),
  }
  return store
}

let storage: ReturnType<typeof fakeStorage>
beforeEach(() => {
  storage = fakeStorage()
  vi.stubGlobal('localStorage', storage)
})

const sale = (id: string): QueuedSale => ({
  saleId: id,
  tenantId: 't1',
  createdAt: '2026-12-01T12:00:00.000Z',
  sellerName: 'Ana',
  posToken: 'tok',
  registerId: 'r1',
  shiftId: 's1',
  rateVes: 100,
  rateDate: '2026-12-01',
  totalUsd: 1,
  totalVes: 100,
  items: [{ product_id: 'p1', name: 'Recarga', qty: 1, unit_price_usd: 1, line_total_usd: 1 }],
  payments: [{ method: 'cash_usd', amount: 1 }],
  changeUsd: 0,
  changeVes: 0,
})

describe('offline sales queue', () => {
  it('stores a sale and never duplicates it', () => {
    expect(enqueueOfflineSale(sale('a'))).toHaveLength(1)
    expect(enqueueOfflineSale(sale('a'))).toHaveLength(1)
    expect(readOfflineQueue('t1')[0].status).toBe('pending')
  })

  it('says so when the device could not store the sale', () => {
    storage.full = true
    expect(enqueueOfflineSale(sale('a'))).toBeNull()
    expect(readOfflineQueue('t1')).toHaveLength(0)
  })

  it('keeps a rejected sale with its reason instead of dropping it', () => {
    enqueueOfflineSale(sale('a'))
    enqueueOfflineSale(sale('b'))
    updateQueuedSale('t1', 'a', { status: 'failed', error: 'La tasa no coincide' })
    const queue = readOfflineQueue('t1')
    expect(queue.filter(isFailed).map((s) => s.saleId)).toEqual(['a'])
    expect(queue.find((s) => s.saleId === 'b')?.status).toBe('pending')
    expect(removeQueuedSale('t1', 'b').map((s) => s.saleId)).toEqual(['a'])
  })
})

describe('offline PIN unlock', () => {
  const session = (sellerId: string, hoursLeft = 12) => ({
    token: `token-${sellerId}`,
    sellerId,
    sellerName: sellerId,
    expiresAt: new Date(Date.now() + hoursLeft * 3_600_000).toISOString(),
  })

  it('brings back the session of the seller who owns the PIN', async () => {
    await rememberPin('t1', session('ana'), '5826')
    await rememberPin('t1', session('luis'), '7391')
    const result = await unlockOffline('t1', '7391')
    expect(result.ok && result.session.sellerId).toBe('luis')
    expect(JSON.stringify(localStorage.getItem('llenapp-pos-pins:t1'))).not.toContain('7391')
  })

  it('rejects a wrong PIN and locks after 5 failures', async () => {
    await rememberPin('t1', session('ana'), '5826')
    for (let i = 0; i < 4; i++) expect((await unlockOffline('t1', '0000')).ok).toBe(false)
    expect(await unlockOffline('t1', '0000')).toEqual({ ok: false, reason: 'invalid', remaining: 0 })
    expect(await unlockOffline('t1', '5826')).toEqual({ ok: false, reason: 'locked' })
  })

  it('forgets expired sessions and everything on sign-out', async () => {
    await rememberPin('t1', session('old', -1), '1111')
    expect(await unlockOffline('t1', '1111')).toEqual({ ok: false, reason: 'none' })
    await rememberPin('t1', session('ana'), '5826')
    expect(forgetPins('t1')).toEqual(['token-ana'])
    expect(await unlockOffline('t1', '5826')).toEqual({ ok: false, reason: 'none' })
  })
})

describe('slow connections', () => {
  it('treats our own time limit as "no connection"', () => {
    expect(isNetworkError({ message: 'AbortError: signal timed out', code: '' })).toBe(true)
    expect(isNetworkError({ message: 'TimeoutError: signal timed out', code: '' })).toBe(true)
    expect(isNetworkError({ name: 'AuthRetryableFetchError', message: 'Failed to fetch' })).toBe(true)
  })
})
