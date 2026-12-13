import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Check, Copy, Loader2 } from 'lucide-react'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ErrorText, Field } from '@/components/Field'
import { cn } from '@/lib/utils'
import { callControl, type ControlCredentials } from './api'

const RESERVED_SLUGS = new Set([
  'login', 'panel', 'pos', 'reparto', 'calidad', 'v', 'pedir', 'pedido',
  'sin-acceso', 'plataforma', 'control', 'admin', 'api', 'assets', 'precios',
  'privacidad', 'terminos', 'soporte', 'demo', 'demo-llenapp',
])

function slugify(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

const companySchema = z.object({
  name: z.string().trim().min(2, 'Escribe el nombre de la empresa'),
  slug: z
    .string()
    .regex(/^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$/, 'Solo minúsculas, números y guiones (3 a 40)')
    .refine((s) => !RESERVED_SLUGS.has(s), 'Esa dirección web está reservada por Llenapp'),
  tax_id: z.union([z.literal(''), z.string().trim().toUpperCase().regex(/^[JVEGPC]-?\d{8}-?\d$/, 'Formato de RIF: J-12345678-9')]),
  phone: z.union([z.literal(''), z.string().transform((v) => v.replace(/[\s()-]/g, '')).pipe(z.string().regex(/^\+?\d{7,15}$/, 'Teléfono no válido'))]),
})

const ownerSchema = z.object({
  full_name: z.string().trim().min(2, 'Escribe el nombre del dueño'),
  email: z.string().trim().email('Correo no válido'),
})

const STEPS = ['Empresa', 'Dueño', 'Plan', 'Listo'] as const

export function ControlWizard({
  creds,
  onClose,
  onDone,
}: {
  creds: ControlCredentials
  onClose: () => void
  onDone: () => void
}) {
  const [step, setStep] = useState(0)
  const [company, setCompany] = useState({ name: '', slug: '', legal_name: '', tax_id: '', phone: '', address: '' })
  const [slugTouched, setSlugTouched] = useState(false)
  const [owner, setOwner] = useState({ full_name: '', email: '' })
  const [template, setTemplate] = useState(true)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [copied, setCopied] = useState(false)
  const base = creds.clientOrigin.replace(/\/+$/, '')

  const welcome = useMutation({
    mutationFn: async (email: string) => {
      const { error } = await creds.client.auth.resetPasswordForEmail(email, { redirectTo: `${base}/recuperar?bienvenida=1` })
      if (error) throw error
    },
  })

  const create = useMutation({
    mutationFn: () =>
      callControl<{ tenant_id: string }>(creds, {
        action: 'create_tenant',
        company: Object.fromEntries(Object.entries(company).filter(([, v]) => v.trim() !== '')),
        owner: { full_name: owner.full_name.trim(), email: owner.email.trim(), password: crypto.randomUUID() },
        plan: 'pro',
        template: template ? 'water_plant' : 'none',
      }),
    onSuccess: () => {
      setStep(3)
      onDone()
      welcome.mutate(owner.email.trim())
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

  const summary = `Acceso a Llenapp · ${company.name}\nEntrar al panel: ${base}/login\nUsuario: ${owner.email}\nDefine tu contraseña con el enlace enviado a tu correo. Si no lo encuentras, puedes solicitar otro desde «Olvidé mi contraseña».\nEnlace de pedidos para tus clientes: ${base}/${company.slug}`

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
              <Input
                id="ob-name"
                value={company.name}
                autoFocus
                onChange={(e) => {
                  const name = e.target.value
                  setCompany((c) => ({ ...c, name, slug: slugTouched ? c.slug : slugify(name) }))
                }}
              />
            </Field>
            <Field id="ob-slug" label="Dirección web corta" error={errors.slug} hint={`Portal público: ${base}/${company.slug || 'empresa'}`}>
              <Input
                id="ob-slug"
                className="font-mono"
                value={company.slug}
                onChange={(e) => {
                  setSlugTouched(true)
                  setCompany((c) => ({ ...c, slug: slugify(e.target.value) }))
                }}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field id="ob-rif" label="RIF (opcional)" error={errors.tax_id}>
                <Input id="ob-rif" className="font-mono" value={company.tax_id} onChange={(e) => setCompany((c) => ({ ...c, tax_id: e.target.value }))} />
              </Field>
              <Field id="ob-phone" label="Teléfono (opcional)" error={errors.phone}>
                <Input id="ob-phone" inputMode="tel" className="tabular-nums" value={company.phone} onChange={(e) => setCompany((c) => ({ ...c, phone: e.target.value }))} />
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
            <p className="text-sm text-muted-foreground">Al crear la planta, el dueño recibirá un enlace para elegir su contraseña.</p>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="rounded-lg border border-primary/40 bg-accent p-3">
              <p className="text-sm font-semibold">Plan único · US$15 al mes</p>
              <p className="mt-1 text-xs text-muted-foreground">Sin instalación. Incluye caja, inventario, reportes, pedidos web, reparto, clientes y calidad.</p>
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={template} onChange={(e) => setTemplate(e.target.checked)} className="mt-0.5 size-4 accent-primary" />
              <span>
                Cargar catálogo base de planta de agua
                <span className="block text-xs text-muted-foreground">Recargas, hielo, botellón y tapas con sus litros listos para ponerles precio.</span>
              </span>
            </label>
            <div className="rounded-md border bg-secondary/40 p-3 text-sm">
              <p className="font-medium">{company.name}</p>
              <p className="text-xs text-muted-foreground">Dueño: {owner.full_name} ({owner.email}) · US$15 al mes</p>
            </div>
            <ErrorText>{create.isError ? (create.error as Error).message : null}</ErrorText>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <p className="text-sm font-medium">Empresa lista</p>
            {welcome.isPending && <p role="status" className="text-sm text-muted-foreground">Enviando el correo de bienvenida…</p>}
            {welcome.isSuccess && <p role="status" className="text-sm">Solicitud de envío aceptada para {owner.email.trim()}.</p>}
            {welcome.isError && (
              <div className="space-y-2">
                <p role="alert" className="text-sm text-destructive">La empresa quedó creada. No pudimos enviar el correo de bienvenida.</p>
                <Button variant="outline" onClick={() => welcome.mutate(owner.email.trim())}>Reintentar envío</Button>
              </div>
            )}
            <pre className="rounded-md border bg-secondary/40 p-3 text-xs whitespace-pre-wrap">{summary}</pre>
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
            <Button onClick={onClose} disabled={welcome.isPending}>Cerrar</Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
