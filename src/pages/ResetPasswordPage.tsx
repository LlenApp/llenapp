import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Loader2 } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { Logo } from '@/components/Logo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export function ResetPasswordPage() {
  const { status } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const token = params.get('token_hash')
  const welcome = params.get('bienvenida') === '1'
  const [verified, setVerified] = useState(false)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)

  async function verifyLink() {
    if (!token) return
    setBusy(true)
    setError(null)
    const { error: verifyError } = await supabase.auth.verifyOtp({ token_hash: token, type: 'recovery' })
    setBusy(false)
    if (verifyError) return setError('Este enlace expiró o ya fue utilizado. Solicita uno nuevo desde Iniciar sesión.')
    setVerified(true)
    navigate(welcome ? '/recuperar?bienvenida=1' : '/recuperar', { replace: true })
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (password.length < 8) return setError('La nueva contraseña debe tener al menos 8 caracteres.')
    if (password !== confirm) return setError('Las contraseñas no coinciden.')
    setError(null)
    setBusy(true)
    const { error: updateErr } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (updateErr) return setError(toSpanishError(updateErr))
    setDone(true)
    setTimeout(() => navigate('/entrar', { replace: true }), 1200)
  }

  return (
    <div className="flex min-h-svh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Logo name="Llenapp" className="mb-8" />
        <div className="space-y-4 rounded-lg border bg-card p-6 shadow-e1">
          <h1 className="text-lg font-extrabold tracking-tight">Nueva contraseña</h1>
          {token && !verified ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">{welcome ? 'Activa tu acceso de dueño para definir tu contraseña.' : 'Confirma el enlace para definir una nueva contraseña.'}</p>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <Button onClick={verifyLink} disabled={busy}>{busy ? 'Verificando…' : 'Continuar'}</Button>
              {error && <Link className="block text-sm underline" to="/login">Ir a iniciar sesión</Link>}
            </div>
          ) : status === 'loading' ? (
            <p className="text-sm text-muted-foreground">Verificando enlace…</p>
          ) : status === 'signed-out' ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Este enlace expiró o ya fue utilizado. Solicita uno nuevo desde Iniciar sesión.</p>
              <Button asChild className="w-full">
                <Link to="/login">Ir a iniciar sesión</Link>
              </Button>
            </div>
          ) : done ? (
            <p role="status" className="rounded-md bg-success-muted px-3 py-2.5 text-sm font-medium text-success">
              Contraseña actualizada. Entrando a tu panel…
            </p>
          ) : (
            <form onSubmit={onSubmit} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="np-1">Nueva contraseña</Label>
                <Input
                  id="np-1"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  maxLength={72}
                  autoFocus
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="np-2">Repetir contraseña</Label>
                <Input
                  id="np-2"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  maxLength={72}
                />
              </div>
              {error && (
                <p role="alert" className="rounded-md border border-destructive/30 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              )}
              <Button type="submit" className="w-full" disabled={busy}>
                {busy && <Loader2 className="animate-spin" aria-hidden />}
                Guardar contraseña
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
