import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router'
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react'
import { z } from 'zod'
import { useAuth } from '@/auth/context'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { LlenappWordmark } from '@/components/Logo'

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Escribe tu correo.').email('Ese correo no es válido.'),
  password: z.string().min(1, 'Escribe tu contraseña.'),
})

const emailSchema = z.string().trim().min(1, 'Escribe tu correo.').email('Ese correo no es válido.')

type FieldErrors = Partial<Record<keyof z.infer<typeof loginSchema>, string>>

export function LoginPage() {
  const { status } = useAuth()
  const [mode, setMode] = useState<'login' | 'recover'>('login')
  const [emailText, setEmailText] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [recoverSent, setRecoverSent] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    document.title = mode === 'recover' ? 'Recuperar contraseña · Llenapp' : 'Iniciar sesión · Llenapp'
  }, [mode])

  if (status === 'signed-in') return <Navigate to="/entrar" replace />

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    const form = new FormData(event.currentTarget)
    const parsed = loginSchema.safeParse({ email: form.get('email'), password: form.get('password') })

    if (!parsed.success) {
      const errors: FieldErrors = {}
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof FieldErrors
        errors[key] ??= issue.message
      }
      setFieldErrors(errors)
      return
    }

    setFieldErrors({})
    setSubmitting(true)
    const { error } = await supabase.auth.signInWithPassword(parsed.data)
    setSubmitting(false)
    if (error) setFormError(toSpanishError(error))
  }

  async function onRecover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    const parsed = emailSchema.safeParse(emailText)
    if (!parsed.success) {
      setFieldErrors({ email: parsed.error.issues[0]?.message })
      return
    }
    setFieldErrors({})
    setSubmitting(true)
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
      redirectTo: `${window.location.origin}/recuperar`,
    })
    setSubmitting(false)
    if (error) {
      setFormError(toSpanishError(error))
      return
    }
    setRecoverSent(true)
  }

  return (
    <div className="flex min-h-svh flex-col items-center justify-center bg-background px-5 py-10 safe-top">
      <div className="w-full max-w-sm">
        <div className="mb-7 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center text-foreground hover:opacity-90">
            <LlenappWordmark size="md" />
          </Link>
          <Link to="/" className="text-xs font-medium text-muted-foreground hover:text-foreground">
            Inicio
          </Link>
        </div>

        {mode === 'login' ? (
          <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-2xl border bg-card p-6">
            <div>
              <h1 className="font-display text-xl font-extrabold tracking-tight">Iniciar sesión</h1>
              <p className="mt-1 text-xs text-muted-foreground">Entra al panel de tu planta, punto de venta o reparto.</p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="email">Correo</Label>
              <div className="relative flex items-center">
                <Mail className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground" aria-hidden />
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  inputMode="email"
                  placeholder="tu@correo.com"
                  className="pl-10"
                  value={emailText}
                  onChange={(e) => {
                    setEmailText(e.target.value)
                    if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }))
                  }}
                  autoFocus
                  aria-invalid={!!fieldErrors.email}
                  aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                />
              </div>
              {fieldErrors.email && (
                <p id="email-error" role="alert" className="text-xs font-medium text-destructive">{fieldErrors.email}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Contraseña</Label>
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null)
                    setFieldErrors({})
                    setRecoverSent(false)
                    setMode('recover')
                  }}
                  className="text-xs font-semibold text-primary-text hover:underline"
                >
                  ¿Olvidaste tu clave?
                </button>
              </div>
              <div className="relative flex items-center">
                <Lock className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground" aria-hidden />
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="pr-10 pl-10"
                  onChange={() => {
                    if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }))
                  }}
                  aria-invalid={!!fieldErrors.password}
                  aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  className="absolute right-2.5 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                </button>
              </div>
              {fieldErrors.password && (
                <p id="password-error" role="alert" className="text-xs font-medium text-destructive">{fieldErrors.password}</p>
              )}
            </div>

            {formError && (
              <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive-muted/40 px-3 py-2 text-xs font-medium text-destructive">
                {formError}
              </p>
            )}

            <Button type="submit" className="h-11 w-full rounded-xl font-bold" disabled={submitting}>
              {submitting ? <Loader2 className="animate-spin" aria-hidden /> : null}
              Entrar al sistema
              {!submitting && <ArrowRight className="size-4" aria-hidden />}
            </Button>
          </form>
        ) : (
          <div className="space-y-4 rounded-2xl border bg-card p-6">
            <button
              type="button"
              onClick={() => {
                setFormError(null)
                setFieldErrors({})
                setMode('login')
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-3.5" aria-hidden /> Volver a iniciar sesión
            </button>
            <div>
              <h1 className="font-display text-xl font-extrabold tracking-tight">Recuperar contraseña</h1>
              <p className="mt-1 text-xs text-muted-foreground">Te enviaremos un enlace seguro a tu correo para crear una clave nueva.</p>
            </div>

            {recoverSent ? (
              <p role="status" className="rounded-xl bg-success-muted px-3.5 py-3 text-sm font-medium text-success">
                Si ese correo está registrado, recibirás el enlace en unos segundos. Revisa también tu carpeta de correo no deseado.
              </p>
            ) : (
              <form onSubmit={onRecover} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="rec-email">Correo de tu cuenta</Label>
                  <div className="relative flex items-center">
                    <Mail className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground" aria-hidden />
                    <Input
                      id="rec-email"
                      type="email"
                      inputMode="email"
                      placeholder="tu@correo.com"
                      className="pl-10"
                      value={emailText}
                      onChange={(e) => setEmailText(e.target.value)}
                      autoFocus
                      aria-invalid={!!fieldErrors.email}
                    />
                  </div>
                  {fieldErrors.email && <p className="text-xs font-medium text-destructive">{fieldErrors.email}</p>}
                </div>
                {formError && (
                  <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive-muted/40 px-3 py-2 text-xs font-medium text-destructive">
                    {formError}
                  </p>
                )}
                <Button type="submit" className="h-11 w-full rounded-xl font-bold" disabled={submitting}>
                  {submitting && <Loader2 className="animate-spin" aria-hidden />}
                  Enviar enlace de recuperación
                </Button>
              </form>
            )}
          </div>
        )}

        <p className="mt-5 text-center text-xs text-muted-foreground">
          ¿Eres vendedor o repartidor? Pide tu acceso al dueño de la planta.
        </p>
      </div>
    </div>
  )
}
