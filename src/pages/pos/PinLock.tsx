import { useCallback, useEffect, useRef, useState } from 'react'
import { Delete, Loader2, LogOut } from 'lucide-react'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Logo } from '@/components/Logo'
import { supabase } from '@/lib/supabase'
import { isNetworkError, toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { rememberPin, unlockOffline } from './pinCache'

export type PosSession = { token: string; sellerId: string; sellerName: string; expiresAt: string }

const unlockSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    token: z.string(),
    seller_id: z.string(),
    seller_name: z.string(),
    expires_at: z.string(),
  }),
  z.object({
    ok: z.literal(false),
    error: z.string(),
    message: z.string(),
    remaining: z.number().optional(),
  }),
])

/** Shared-device lock screen: each seller types their 4-digit PIN. */
export function PinLock({
  tenantId,
  companyName,
  onUnlock,
  onSignOut,
}: {
  tenantId: string
  companyName: string
  onUnlock: (s: PosSession) => void
  onSignOut: () => void
}) {
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  // Without internet the PIN is checked on this device (sellers who unlocked it before).
  const submitOffline = useCallback(
    async (value: string) => {
      const result = await unlockOffline(tenantId, value)
      if (result.ok) return onUnlock(result.session)
      if (result.reason === 'none') {
        setMessage('Sin internet solo pueden entrar quienes ya usaron este equipo en las últimas 12 horas.')
      } else if (result.reason === 'locked') {
        setMessage('Demasiados intentos. Espera 5 minutos.')
      } else {
        setMessage(
          result.remaining
            ? `PIN incorrecto. Te quedan ${result.remaining} ${result.remaining === 1 ? 'intento' : 'intentos'}.`
            : 'PIN incorrecto.',
        )
      }
    },
    [tenantId, onUnlock],
  )

  const submit = useCallback(
    async (value: string) => {
      setBusy(true)
      setMessage(null)
      const clear = () => {
        setBusy(false)
        pinRef.current = ''
        setPin('')
      }
      if (!navigator.onLine) {
        await submitOffline(value)
        return clear()
      }
      const { data, error } = await supabase
        .rpc('pos_unlock', { p_tenant_id: tenantId, p_pin: value })
        .abortSignal(AbortSignal.timeout(10_000))
      if (error) {
        if (isNetworkError(error)) await submitOffline(value)
        else setMessage(toSpanishError(error))
        return clear()
      }
      const result = unlockSchema.parse(data)
      if (result.ok) {
        const session = {
          token: result.token,
          sellerId: result.seller_id,
          sellerName: result.seller_name,
          expiresAt: result.expires_at,
        }
        await rememberPin(tenantId, session, value).catch(() => undefined)
        clear()
        return onUnlock(session)
      }
      clear()
      if (result.error === 'invalid_pin') {
        setMessage(
          result.remaining && result.remaining > 0
            ? `PIN incorrecto. Te quedan ${result.remaining} ${result.remaining === 1 ? 'intento' : 'intentos'}.`
            : 'PIN incorrecto.',
        )
      } else {
        setMessage(result.message)
      }
    },
    [tenantId, onUnlock, submitOffline],
  )

  // The side effect (submit) stays outside the state updater: React may run
  // updaters twice in development, which would send the PIN twice.
  // A ref keeps fast typing correct even before React re-renders.
  const pinRef = useRef('')
  const setBoth = useCallback((value: string) => {
    pinRef.current = value
    setPin(value)
  }, [])

  const press = useCallback(
    (digit: string) => {
      if (busy || pinRef.current.length >= 4) return
      const next = pinRef.current + digit
      setBoth(next)
      if (next.length === 4) void submit(next)
    },
    [busy, submit, setBoth],
  )

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (/^[0-9]$/.test(e.key)) press(e.key)
      else if (e.key === 'Backspace') setBoth(pinRef.current.slice(0, -1))
      else if (e.key === 'Escape') setBoth('')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [press, setBoth])

  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b bg-card safe-top">
        <div className="flex h-14 items-center justify-between px-5">
          <Logo name={companyName} />
          <Button variant="ghost" size="sm" onClick={onSignOut}>
            <LogOut aria-hidden />
            Cerrar estación
          </Button>
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center p-6">
        <div className="w-full max-w-xs rounded-3xl border border-border/80 bg-card p-6 text-center shadow-sm">
          <h1 className="font-display text-xl font-bold">Ingresa tu PIN</h1>
          <p className="mt-1 text-sm text-muted-foreground">Cada venta queda a tu nombre.</p>

          <div className="mt-6 flex justify-center gap-3" aria-live="polite" aria-label={`${pin.length} de 4 dígitos`}>
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={cn(
                  'size-3.5 rounded-full border border-foreground/40 transition-all',
                  i < pin.length && 'scale-110 border-primary bg-primary',
                )}
              />
            ))}
          </div>

          <p className="mt-4 h-5 text-sm text-destructive" role="alert">
            {busy ? <Loader2 className="mx-auto size-4 animate-spin text-muted-foreground" aria-label="Verificando" /> : message}
          </p>

          <div className="mt-4 grid grid-cols-3 gap-2.5">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <Button key={d} variant="outline" size="pos" className="h-15 rounded-2xl border-border/80 font-display text-xl font-bold" onClick={() => press(d)}>
                {d}
              </Button>
            ))}
            <span />
            <Button variant="outline" size="pos" className="h-15 rounded-2xl border-border/80 font-display text-xl font-bold" onClick={() => press('0')}>
              0
            </Button>
            <Button
              variant="ghost"
              size="pos"
              className="h-15 rounded-2xl"
              onClick={() => setBoth(pinRef.current.slice(0, -1))}
              aria-label="Borrar"
            >
              <Delete />
            </Button>
          </div>
        </div>
      </main>
    </div>
  )
}
