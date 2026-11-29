import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { z } from 'zod'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { SettingsSection } from './SettingsSection'
import { DeliverySettings } from './DeliverySettings'

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), schema.nullable())

// Mirrors the CHECK constraints in the database.
const companySchema = z.object({
  name: z.string().trim().min(2, 'Mínimo 2 letras.').max(120, 'Máximo 120 caracteres.'),
  legal_name: optional(z.string().trim().max(160, 'Máximo 160 caracteres.')),
  tax_id: optional(
    z.string().trim().toUpperCase().regex(/^[JVEGPC]-?\d{8}-?\d$/, 'Formato de RIF: J-12345678-9'),
  ),
  phone: optional(
    z
      .string()
      .transform((v) => v.replace(/[\s()-]/g, ''))
      .pipe(z.string().regex(/^\+?\d{7,15}$/, 'Solo números, por ejemplo +584121234567')),
  ),
  address: optional(z.string().trim().max(300, 'Máximo 300 caracteres.')),
})

type CompanyForm = z.infer<typeof companySchema>
type FieldErrors = Partial<Record<keyof CompanyForm, string>>

const FIELDS: { key: keyof CompanyForm; label: string; mono?: boolean; inputMode?: 'tel' }[] = [
  { key: 'name', label: 'Nombre comercial' },
  { key: 'legal_name', label: 'Razón social' },
  { key: 'tax_id', label: 'RIF', mono: true },
  { key: 'phone', label: 'Teléfono', mono: true, inputMode: 'tel' },
  { key: 'address', label: 'Dirección' },
]

export function CompanyPage() {
  const { membership, hasModule } = useAuth()
  const queryClient = useQueryClient()
  const tenantId = membership?.tenant_id
  const canEdit = membership?.role === 'owner'
  const [errors, setErrors] = useState<FieldErrors>({})
  const [saved, setSaved] = useState(false)

  const company = useQuery({
    queryKey: ['tenant', tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('tenants')
        .select('id, name, legal_name, tax_id, phone, address')
        .eq('id', tenantId!)
        .single()
      if (error) throw error
      return data
    },
  })

  const save = useMutation({
    mutationFn: async (values: CompanyForm) => {
      const { error } = await supabase.from('tenants').update(values).eq('id', tenantId!)
      if (error) throw error
    },
    onSuccess: () => {
      setSaved(true)
      queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] })
      queryClient.invalidateQueries({ queryKey: ['my-context'] })
    },
  })

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaved(false)
    const form = Object.fromEntries(new FormData(event.currentTarget))
    const parsed = companySchema.safeParse(form)
    if (!parsed.success) {
      const next: FieldErrors = {}
      for (const issue of parsed.error.issues) next[issue.path[0] as keyof CompanyForm] ??= issue.message
      setErrors(next)
      return
    }
    setErrors({})
    save.mutate(parsed.data)
  }

  return (
    <>
      <PageHeader
        title="Empresa"
        description={canEdit ? 'Datos que aparecen en las notas de entrega.' : 'Solo el dueño puede cambiar estos datos.'}
      />

      {company.isPending ? (
        <div className="space-y-4 rounded-2xl border border-border/80 bg-card p-5">
          {FIELDS.map((f) => (
            <Skeleton key={f.key} className="h-14" />
          ))}
        </div>
      ) : company.isError ? (
        <p role="alert" className="text-sm text-destructive">{toSpanishError(company.error)}</p>
      ) : (
        <form onSubmit={onSubmit} noValidate className="max-w-xl space-y-4 rounded-2xl border border-border/80 bg-card p-5 md:p-6">
          <fieldset disabled={!canEdit || save.isPending} className="space-y-4">
            {FIELDS.map((f) => (
              <div key={f.key} className="space-y-1.5">
                <Label htmlFor={f.key}>{f.label}</Label>
                <Input
                  id={f.key}
                  name={f.key}
                  defaultValue={company.data[f.key] ?? ''}
                  inputMode={f.inputMode}
                  className={f.mono ? 'tabular-nums' : undefined}
                  aria-invalid={!!errors[f.key]}
                  aria-describedby={errors[f.key] ? `${f.key}-error` : undefined}
                />
                {errors[f.key] && (
                  <p id={`${f.key}-error`} className="text-xs text-destructive">{errors[f.key]}</p>
                )}
              </div>
            ))}
          </fieldset>

          {save.isError && (
            <p role="alert" className="text-sm text-destructive">{toSpanishError(save.error)}</p>
          )}

          {canEdit && (
            <div className="flex items-center gap-3">
              <Button type="submit" disabled={save.isPending}>
                {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
                Guardar
              </Button>
              {saved && <span className="text-sm text-muted-foreground" role="status">Cambios guardados.</span>}
            </div>
          )}
        </form>
      )}

      <SettingsSection />
      {(hasModule('delivery') || hasModule('web_orders')) && <DeliverySettings />}
    </>
  )
}
