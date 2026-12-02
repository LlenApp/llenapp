import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { isNetworkError, toSpanishError } from '@/lib/errors'
import { enqueueOfflineSale, isFailed, readOfflineQueue, removeQueuedSale, updateQueuedSale, type QueuedSale } from './offlinePos'

const RETRY_MS = 20_000
const TIMEOUT_MS = 15_000

function send(item: QueuedSale) {
  return supabase
    .rpc('sync_offline_sale', {
      p_tenant_id: item.tenantId,
      p_sale_id: item.saleId,
      p_sold_at: item.createdAt,
      p_items: item.items.map((l) => ({ product_id: l.product_id, qty: l.qty, unit_price_usd: l.unit_price_usd })),
      p_payments: item.payments,
      p_change_usd: item.changeUsd,
      p_change_ves: item.changeVes,
      p_rate_ves: item.rateVes,
      p_rate_date: item.rateDate,
      p_pos_token: item.posToken ?? undefined,
      p_customer_name: item.customerName,
      p_customer_phone: item.customerPhone,
      p_register_id: item.registerId ?? undefined,
      p_shift_id: item.shiftId ?? undefined,
    })
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
}

/**
 * Sales made without internet on this device, and their delivery to the server.
 * Runs while the POS is open (also behind the PIN screen). A rejected sale is
 * marked "failed" with the reason and never blocks the ones after it.
 */
export function useOfflineQueue(tenantId: string) {
  const queryClient = useQueryClient()
  const [queue, setQueue] = useState<QueuedSale[]>(() => readOfflineQueue(tenantId))
  const [syncing, setSyncing] = useState(false)
  const running = useRef(false)

  const sync = useCallback(
    async (retryFailed = false) => {
      if (running.current) return
      running.current = true
      setSyncing(true)
      let delivered = 0
      try {
        if (retryFailed) {
          for (const s of readOfflineQueue(tenantId).filter(isFailed)) {
            updateQueuedSale(tenantId, s.saleId, { status: 'pending', error: undefined })
          }
        }
        for (const item of readOfflineQueue(tenantId).filter((s) => !isFailed(s))) {
          const { error } = await send(item)
          if (!error) {
            removeQueuedSale(tenantId, item.saleId)
            delivered++
          } else if (isNetworkError(error)) {
            break // still offline: try again later, in the same order
          } else {
            updateQueuedSale(tenantId, item.saleId, {
              status: 'failed',
              error: toSpanishError(error),
              attempts: (item.attempts ?? 0) + 1,
            })
          }
        }
      } finally {
        running.current = false
        setSyncing(false)
        setQueue(readOfflineQueue(tenantId))
        if (delivered > 0) {
          void queryClient.invalidateQueries({ queryKey: ['products', tenantId] })
          void queryClient.invalidateQueries({ queryKey: ['shift', tenantId] })
        }
      }
    },
    [tenantId, queryClient],
  )

  const pending = queue.filter((s) => !isFailed(s)).length
  const failed = queue.length - pending

  // Try on start, when the connection or the window comes back, and every 20 s.
  useEffect(() => {
    const trigger = () => {
      if (navigator.onLine) void sync()
    }
    window.addEventListener('online', trigger)
    window.addEventListener('focus', trigger)
    const interval = pending > 0 ? window.setInterval(trigger, RETRY_MS) : undefined
    const first = pending > 0 ? window.setTimeout(trigger, 0) : undefined
    return () => {
      window.removeEventListener('online', trigger)
      window.removeEventListener('focus', trigger)
      if (interval) window.clearInterval(interval)
      if (first) window.clearTimeout(first)
    }
  }, [pending, sync])

  // Another tab of the app may change the same queue.
  useEffect(() => {
    const onStorage = () => setQueue(readOfflineQueue(tenantId))
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [tenantId])

  // Closing the app with unsent sales asks for confirmation.
  useEffect(() => {
    if (queue.length === 0) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [queue.length])

  /** Stores a sale on this device. False when it could not be stored. */
  const add = useCallback((sale: QueuedSale) => {
    const next = enqueueOfflineSale(sale)
    if (!next) return false
    setQueue(next)
    return true
  }, [])

  const discard = useCallback(
    (saleId: string) => setQueue(removeQueuedSale(tenantId, saleId)),
    [tenantId],
  )

  return { queue, pending, failed, syncing, sync, add, discard }
}

export type OfflineQueue = ReturnType<typeof useOfflineQueue>
