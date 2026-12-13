import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { Bell, X } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'

function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    for (const [freq, start] of [
      [587.33, 0],
      [880, 0.12],
    ] as const) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + start)
      gain.gain.setValueAtTime(0.0001, now + start)
      gain.gain.exponentialRampToValueAtTime(0.12, now + start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + 0.25)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + start)
      osc.stop(now + start + 0.26)
    }
  } catch {
    // Browser blocked autoplay before user interaction; visual banner still shows.
  }
}

export function RealtimeOrdersNotifier() {
  const { membership, hasModule } = useAuth()
  const queryClient = useQueryClient()
  const [notice, setNotice] = useState<{ text: string; to: string } | null>(null)
  const tenantId = membership?.tenant_id
  const enabled = !!tenantId && hasModule('delivery')

  useEffect(() => {
    if (!enabled || !tenantId) return

    const channel = supabase
      .channel(`panel-live-${tenantId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'orders', filter: `tenant_id=eq.${tenantId}` },
        (payload) => {
          const row = payload.new as { number?: number; contact_name?: string; channel?: string }
          for (const key of ['orders', 'orders-list', 'panel-home-sdui']) {
            queryClient.invalidateQueries({ queryKey: [key, tenantId] })
          }
          if (row.channel === 'web') {
            playChime()
            setNotice({
              text: `Nuevo pedido web${row.number ? ` #${String(row.number).padStart(4, '0')}` : ''}${row.contact_name ? ` de ${row.contact_name}` : ''}`,
              to: '/panel/pedidos',
            })
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'order_payment_reports', filter: `tenant_id=eq.${tenantId}` },
        () => {
          for (const key of ['orders-list', 'payments-to-review', 'panel-home-sdui']) {
            queryClient.invalidateQueries({ queryKey: [key, tenantId] })
          }
          playChime()
          setNotice({
            text: 'Un cliente acaba de enviar un comprobante de pago para revisar.',
            to: '/panel/pedidos',
          })
        },
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [enabled, tenantId, queryClient])

  if (!notice) return null

  return (
    <div role="status" className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-primary/30 bg-accent px-4 py-2.5 text-sm text-accent-foreground shadow-e1">
      <Link to={notice.to} onClick={() => setNotice(null)} className="flex min-w-0 flex-1 items-center gap-2.5 font-semibold hover:underline">
        <Bell className="size-4 shrink-0" aria-hidden />
        <span className="truncate">{notice.text} · Ver ahora</span>
      </Link>
      <Button variant="ghost" size="icon-sm" aria-label="Cerrar aviso" onClick={() => setNotice(null)}>
        <X />
      </Button>
    </div>
  )
}
