import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { Loader2 } from 'lucide-react'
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

type FieldErrors = Partial<Record<keyof z.infer<typeof loginSchema>, string>>

export function LoginPage() {
  const { status } = useAuth()
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (status === 'signed-in') return <Navigate to="/" replace />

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

  return (
    <div className="flex min-h-svh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Logo name="Iniciar sesión" className="mb-8" />

        <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-lg border bg-card p-6">
          <div className="space-y-1.5">
            <Label htmlFor="email">Correo</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              inputMode="email"
              autoFocus
              aria-invalid={!!fieldErrors.email}
              aria-describedby={fieldErrors.email ? 'email-error' : undefined}
            />
            {fieldErrors.email && (
              <p id="email-error" className="text-xs text-destructive">{fieldErrors.email}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">Contraseña</Label>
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

        <p className="mt-4 text-center text-xs text-muted-foreground">
          ¿No tienes acceso? Pídeselo al dueño de la empresa.
        </p>
      </div>
    </div>
  )
}
