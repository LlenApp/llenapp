import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Check, Copy, Loader2 } from 'lucide-react'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ErrorText, Field } from '@/components/Field'
import { portalUrl } from '@/lib/orders'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'

/** "nombre de la planta" -> "nombre-de-la-planta" */
export function slugify(text: string) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

const companySchema = z.object({
  name: z.string().trim().min(2, 'Escribe el nombre de la empresa'),
  slug: z.string().regex(/^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$/, 'Solo minúsculas, números y guiones (3 a 40)'),
  tax_id: z.union([z.literal(''), z.string().trim().toUpperCase().regex(/^[JVEGPC]-?\d{8}-?\d$/, 'Formato de RIF: J-12345678-9')]),
  phone: z.union([z.literal(''), z.string().transform((v) => v.replace(/[\s()-]/g, '')).pipe(z.string().regex(/^\+?\d{7,15}$/, 'Teléfono no válido'))]),
})
const ownerSchema = z.object({
  full_name: z.string().trim().min(2, 'Escribe el nombre del dueño'),
  email: z.string().trim().email('Correo no válido'),
  password: z.string().min(8, 'Mínimo 8 caracteres'),
})

const STEPS = ['Empresa', 'Dueño', 'Plan', 'Listo'] as const

/** Step-by-step onboarding of a new company and its owner. */
export function OnboardingWizard({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [step, setStep] = useState(0)
  const [company, setCompany] = useState({ name: '', slug: '', legal_name: '', tax_id: '', phone: '', address: '' })
  const [slugTouched, setSlugTouched] = useState(false)
  const [owner, setOwner] = useState({ full_name: '', email: '', password: '' })
  const [plan, setPlan] = useState<'base' | 'pro'>('pro')
  const [template, setTemplate] = useState(true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState(false)

  const create = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke<{ tenant_id?: string; error?: string }>('onboard-tenant', {
        body: {
          company: Object.fromEntries(Object.entries(company).filter(([, v]) => v.trim() !== '')),
          owner,
          plan,
          template: template ? 'water_plant' : 'none',
        },
      })
      if (error) {
        const ctx = (error as { context?: Response }).context
        const body = ctx && typeof ctx.json === 'function' ? ((await ctx.json().catch(() => null)) as { error?: string } | null) : null
        throw new Error(body?.error ?? toSpanishError(error))
      }
      if (!data?.tenant_id) throw new Error(data?.error ?? 'No se pudo crear la empresa')
      return data.tenant_id
    },
    onSuccess: () => {
      setStep(3)
      onDone()
    },
  })

  function next() {
    const result = step === 0 ? companySchema.safeParse(company) : step === 1 ? ownerSchema.safeParse(owner) : null
    if (result && !result.success) {
      const e: Record<string, string> = {}
      for (const i of result.error.issues) e[String(i.path[0])] ??= i.message
      setErrors(e)
      return
    }
    setErrors({})
    if (step === 2) create.mutate()
    else setStep(step + 1)
  }

  const loginUrl = `${window.location.origin}/login`
  const summary = `Acceso al sistema de ${company.name}\nEntrar: ${loginUrl}\nUsuario: ${owner.email}\nContraseña temporal: la que te dimos aparte (cámbiala).${plan === 'pro' ? `\nPedidos de clientes: ${portalUrl(company.slug)}` : ''}`

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nueva empresa</DialogTitle>
          <DialogDescription>
            <span className="flex gap-3 pt-1">
              {STEPS.map((s, i) => (
                <span key={s} className={cn('flex items-center gap-1 text-xs', i === step ? 'font-medium text-foreground' : 'text-muted-foreground')}>
                  <span className={cn('flex size-5 items-center justify-center rounded-full border text-[11px]', i < step && 'border-primary bg-primary text-primary-foreground')}>
                    {i < step ? <Check className="size-3" /> : i + 1}
                  </span>
                  {s}
                </span>
              ))}
            </span>
          </DialogDescription>
        </DialogHeader>

        {step === 0 && (
          <div className="space-y-3">
            <Field id="ob-name" label="Nombre comercial" error={errors.name}>
              <Input id="ob-name" value={company.name} autoFocus onChange={(e) => {
                const name = e.target.value
                setCompany((c) => ({ ...c, name, slug: slugTouched ? c.slug : slugify(name) }))
              }} />
            </Field>
            <Field id="ob-slug" label="Dirección web" error={errors.slug} hint={`Portal: /pedir/${company.slug || '…'}`}>
              <Input id="ob-slug" className="font-mono" value={company.slug} onChange={(e) => { setSlugTouched(true); setCompany((c) => ({ ...c, slug: slugify(e.target.value) })) }} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field id="ob-rif" label="RIF (opcional)" error={errors.tax_id}>
                <Input id="ob-rif" className="font-mono" value={company.tax_id} onChange={(e) => setCompany((c) => ({ ...c, tax_id: e.target.value }))} />
              </Field>
              <Field id="ob-phone" label="Teléfono (opcional)" error={errors.phone}>
                <Input id="ob-phone" inputMode="tel" className="font-mono" value={company.phone} onChange={(e) => setCompany((c) => ({ ...c, phone: e.target.value }))} />
              </Field>
            </div>
            <Field id="ob-legal" label="Razón social (opcional)">
              <Input id="ob-legal" value={company.legal_name} onChange={(e) => setCompany((c) => ({ ...c, legal_name: e.target.value }))} />
            </Field>
            <Field id="ob-address" label="Dirección (opcional)">
              <Input id="ob-address" value={company.address} onChange={(e) => setCompany((c) => ({ ...c, address: e.target.value }))} />
            </Field>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <Field id="ob-oname" label="Nombre del dueño" error={errors.full_name}>
              <Input id="ob-oname" value={owner.full_name} autoFocus onChange={(e) => setOwner((o) => ({ ...o, full_name: e.target.value }))} />
            </Field>
            <Field id="ob-email" label="Correo del dueño" error={errors.email}>
              <Input id="ob-email" type="email" autoComplete="off" value={owner.email} onChange={(e) => setOwner((o) => ({ ...o, email: e.target.value }))} />
            </Field>
            <Field id="ob-pass" label="Contraseña temporal" error={errors.password} hint="Dásela al dueño por un medio privado; que la cambie al entrar.">
              <Input id="ob-pass" type="password" autoComplete="new-password" value={owner.password} onChange={(e) => setOwner((o) => ({ ...o, password: e.target.value }))} />
            </Field>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2">
              {([
                ['base', 'Base', 'Punto de venta, inventario de agua, caja y reportes.'],
                ['pro', 'Pro', 'Todo lo Base + pedidos web, despacho, clientes y calidad.'],
              ] as const).map(([value, title, text]) => (
                <button key={value} type="button" onClick={() => setPlan(value)} aria-pressed={plan === value}
                  className={cn('rounded-lg border p-3 text-left', plan === value ? 'border-primary bg-accent' : 'hover:bg-secondary')}>
                  <p className="text-sm font-semibold">{title}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{text}</p>
                </button>
              ))}
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={template} onChange={(e) => setTemplate(e.target.checked)} className="mt-0.5 size-4 accent-primary" />
              <span>
                Cargar productos típicos de planta de agua
                <span className="block text-xs text-muted-foreground">Recargas, hielo, botellón y tapas con sus litros. Quedan inactivos hasta que el dueño ponga precios.</span>
              </span>
            </label>
            <div className="rounded-md border bg-secondary/40 p-3 text-sm">
              <p className="font-medium">{company.name}</p>
              <p className="text-xs text-muted-foreground">Dueño: {owner.full_name} ({owner.email}) · Plan {plan === 'pro' ? 'Pro' : 'Base'}</p>
            </div>
            <ErrorText>{create.isError ? (create.error as Error).message : null}</ErrorText>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <p className="text-sm">Empresa creada. Envía estos datos al dueño (la contraseña, por otro medio):</p>
            <pre className="rounded-md border bg-secondary/40 p-3 font-mono text-xs whitespace-pre-wrap">{summary}</pre>
            <Button variant="outline" onClick={() => navigator.clipboard.writeText(summary).then(() => setCopied(true))}>
              <Copy aria-hidden /> {copied ? 'Copiado' : 'Copiar mensaje'}
            </Button>
          </div>
        )}

        <div className="flex justify-between gap-2">
          {step > 0 && step < 3 ? (
            <Button variant="outline" onClick={() => setStep(step - 1)} disabled={create.isPending}>Atrás</Button>
          ) : <span />}
          {step < 3 ? (
            <Button onClick={next} disabled={create.isPending}>
              {create.isPending && <Loader2 className="animate-spin" aria-hidden />}
              {step === 2 ? 'Crear empresa' : 'Siguiente'}
            </Button>
          ) : (
            <Button onClick={onClose}>Cerrar</Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
