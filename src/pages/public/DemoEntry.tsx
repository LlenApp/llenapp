import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { FunctionsHttpError } from '@supabase/supabase-js'
import { ArrowRight, Loader2 } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { LlenappWordmark } from '@/components/Logo'
import { Button } from '@/components/ui/button'
import { isDemoMembership } from '@/lib/demo'
import { supabase } from '@/lib/supabase'

type DemoSession = { access_token: string; refresh_token: string; tenant_id: string }

async function errorMessage(error: unknown) {
  if (error instanceof FunctionsHttpError) {
    const body = await error.context.json().catch(() => null)
    if (typeof body?.error === 'string') return body.error
  }
  return 'No se pudo abrir la demo. Revisa tu conexión e inténtalo de nuevo.'
}

/**
 * /demo: signs the visitor into the real demo plant and opens its panel.
 * Someone already signed in to a real plant is asked first, because the demo
 * replaces the session on this browser.
 */
export function DemoEntry() {
  const { status, membership, user, setActiveTenant } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const started = useRef(false)

  useEffect(() => {
    document.title = 'Demo · LlenApp'
  }, [])

  const enter = useCallback(async () => {
    started.current = true
    setBusy(true)
    setError(null)
    try {
      const { data, error: invokeError } = await supabase.functions.invoke<DemoSession>('demo-session', { body: {} })
      if (invokeError || !data) throw invokeError ?? new Error('empty')
      await supabase.auth.signOut({ scope: 'local' })
      const { error: sessionError } = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token })
      if (sessionError) throw sessionError
      setActiveTenant(data.tenant_id)
      navigate('/panel', { replace: true })
    } catch (e) {
      setError(await errorMessage(e))
      setBusy(false)
    }
  }, [navigate, setActiveTenant])

  const inDemo = status === 'signed-in' && isDemoMembership(membership)
  const otherAccount = status === 'signed-in' && !!user && !inDemo

  useEffect(() => {
    if (inDemo) {
      navigate('/panel', { replace: true })
      return
    }
    if (status === 'signed-out' && !started.current) void enter()
  }, [status, inDemo, enter, navigate])

  return (
    <main className="dark flex min-h-svh items-center justify-center bg-[#080D18] px-6 text-foreground">
      <div className="w-full max-w-md text-center">
        <LlenappWordmark size="md" className="mx-auto text-foreground" />
        {otherAccount && !busy ? (
          <div className="mt-8 rounded-2xl border border-[#24304A] bg-[#0B111D] p-6">
            <h1 className="font-display text-2xl font-extrabold tracking-tight">Entrar a la planta de prueba</h1>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Tienes una sesión abierta{user?.full_name ? ` como ${user.full_name}` : ''}. Para abrir la demo se cerrará en este equipo. Tus datos no cambian.
            </p>
            <div className="mt-6 grid gap-2 sm:grid-cols-2">
              <Button variant="outline" asChild><Link to="/entrar">Volver a mi panel</Link></Button>
              <Button onClick={() => void enter()}>Abrir la demo <ArrowRight aria-hidden /></Button>
            </div>
          </div>
        ) : error ? (
          <div role="alert" className="mt-8 rounded-2xl border border-[#24304A] bg-[#0B111D] p-6">
            <h1 className="font-display text-2xl font-extrabold tracking-tight">No se pudo abrir la demo</h1>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{error}</p>
            <div className="mt-6 grid gap-2 sm:grid-cols-2">
              <Button variant="outline" asChild><Link to="/">Volver al inicio</Link></Button>
              <Button onClick={() => void enter()}>Intentar de nuevo</Button>
            </div>
          </div>
        ) : (
          <div role="status" className="mt-8 flex flex-col items-center gap-3 text-muted-foreground">
            <Loader2 className="size-6 animate-spin text-primary-text" aria-hidden />
            <p className="text-sm">Abriendo la planta de prueba Agua Cristalina…</p>
          </div>
        )}
      </div>
    </main>
  )
}
