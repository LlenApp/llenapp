import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { z } from 'zod'
import { useAuth } from '@/auth/context'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Logo } from '@/components/Logo'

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
    <div className="flex min-h-svh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center">
            <Logo name="Llenapp" />
          </Link>
        </div>

        {mode === 'login' ? (
          <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-lg border bg-card p-6 shadow-e1">
            <div>
              <h1 className="text-lg font-extrabold tracking-tight">Iniciar sesión</h1>
              <p className="mt-0.5 text-xs text-muted-foreground">Entra al panel de tu planta o punto de venta.</p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="email">Correo</Label>
              <Input
                id="email"
                name="email"
                type="email"
                autoComplete="username"
                inputMode="email"
                value={emailText}
                onChange={(e) => setEmailText(e.target.value)}
                autoFocus
                aria-invalid={!!fieldErrors.email}
                aria-describedby={fieldErrors.email ? 'email-error' : undefined}
              />
              {fieldErrors.email && (
                <p id="email-error" className="text-xs text-destructive">{fieldErrors.email}</p>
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
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
              <Input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                aria-invalid={!!fieldErrors.password}
                aria-describedby={fieldErrors.password ? 'password-error' : undefined}
              />
              {fieldErrors.password && (
                <p id="password-error" className="text-xs text-destructive">{fieldErrors.password}</p>
              )}
            </div>

            {formError && (
              <p role="alert" className="rounded-md border border-destructive/30 px-3 py-2 text-sm text-destructive">
                {formError}
              </p>
            )}

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting && <Loader2 className="animate-spin" aria-hidden />}
              Entrar
            </Button>
          </form>
        ) : (
          <div className="space-y-4 rounded-lg border bg-card p-6 shadow-e1">
            <button
              type="button"
              onClick={() => {
                setFormError(null)
                setFieldErrors({})
                setMode('login')
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="size-3.5" aria-hidden /> Volver a iniciar sesión
            </button>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight">Recuperar contraseña</h1>
              <p className="mt-0.5 text-xs text-muted-foreground">Te enviaremos un enlace seguro a tu correo para crear una clave nueva.</p>
            </div>

            {recoverSent ? (
              <p role="status" className="rounded-md bg-success-muted px-3 py-2.5 text-sm font-medium text-success">
                Si ese correo está registrado, recibirás el enlace en unos segundos. Revisa también la carpeta de correo no deseado.
              </p>
            ) : (
              <form onSubmit={onRecover} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="rec-email">Correo de tu cuenta</Label>
                  <Input
                    id="rec-email"
                    type="email"
                    inputMode="email"
                    value={emailText}
                    onChange={(e) => setEmailText(e.target.value)}
                    autoFocus
                    aria-invalid={!!fieldErrors.email}
                  />
                  {fieldErrors.email && <p className="text-xs text-destructive">{fieldErrors.email}</p>}
                </div>
                {formError && (
                  <p role="alert" className="rounded-md border border-destructive/30 px-3 py-2 text-sm text-destructive">
                    {formError}
                  </p>
                )}
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting && <Loader2 className="animate-spin" aria-hidden />}
                  Enviar enlace
                </Button>
              </form>
            )}
          </div>
        )}

        <p className="mt-4 text-center text-xs text-muted-foreground">
          ¿Eres vendedor o administrador? Pide tu acceso al dueño de la empresa.
        </p>
      </div>
    </div>
  )
}
