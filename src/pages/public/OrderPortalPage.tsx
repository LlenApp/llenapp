import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Check, CheckCircle2, Copy, Loader2, MessageCircle, Minus, Plus, RotateCcw } from 'lucide-react'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorText, Field, Select } from '@/components/Field'
import { LlenappWordmark, Logo } from '@/components/Logo'
import { formatDate, formatUsd, formatVes, PAYMENT_LABELS, round2 } from '@/lib/format'
import { formatPhone, orderTrackUrl, publicOrderSchema, type PublicOrder } from '@/lib/orders'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import {
  isValidPersonName,
  isValidVePhone,
  personNameSchema,
  sanitizePersonName,
  sanitizeVePhone,
  vePhoneSchema,
} from '@/lib/validation'
import { PayOrderCard } from './PayOrderCard'
import { cn } from '@/lib/utils'

const num = z.coerce.number()
const catalogSchema = z
  .object({
    name: z.string(),
    phone: z.string().nullable(),
    today: z.string(),
    rate_ves: num.nullable(),
    payments: z.record(z.string(), z.string()).optional(),
    products: z.array(z.object({ id: z.string(), name: z.string(), price_usd: num })),
    zones: z.array(z.object({ id: z.string(), name: z.string() })),
    slots: z.array(z.object({ id: z.string(), name: z.string() })),
  })
  .nullable()

const baseSchema = z.object({
  phone: vePhoneSchema,
  name: personNameSchema,
  address: z.string().trim().min(5, 'Escribe la dirección completa (mínimo 5 caracteres)').max(300),
  zone: z.string(),
  slot: z.string(),
  date: z.string().min(1),
})

type SavedBuyer = { phone: string; name: string; address: string; zone: string }

function readSavedBuyer(slug: string): SavedBuyer {
  try {
    const raw = localStorage.getItem(`llenapp-buyer-${slug.toLowerCase()}`)
    if (!raw) return { phone: '', name: '', address: '', zone: '' }
    const parsed = JSON.parse(raw) as Partial<SavedBuyer>
    return {
      phone: sanitizeVePhone(parsed.phone ?? ''),
      name: sanitizePersonName(parsed.name ?? ''),
      address: parsed.address ?? '',
      zone: parsed.zone ?? '',
    }
  } catch {
    return { phone: '', name: '', address: '', zone: '' }
  }
}

function writeSavedBuyer(slug: string, buyer: SavedBuyer) {
  try {
    localStorage.setItem(`llenapp-buyer-${slug.toLowerCase()}`, JSON.stringify(buyer))
  } catch {
    // Ignore private mode storage restriction
  }
}

function clearSavedBuyer(slug: string) {
  try {
    localStorage.removeItem(`llenapp-buyer-${slug.toLowerCase()}`)
  } catch {
    // Ignore private mode storage restriction
  }
}

type Errors = Partial<Record<keyof z.input<typeof baseSchema> | 'items', string>>

function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function StepBadge({ step, done }: { step: number; done: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold tabular-nums transition-colors',
        done
          ? 'border-primary bg-primary text-primary-foreground'
          : 'border-border bg-secondary text-muted-foreground',
      )}
      aria-hidden
    >
      {done ? <Check className="size-3.5" strokeWidth={3} /> : step}
    </span>
  )
}

/** Public ordering page: no account, the customer is identified by phone. */
export function OrderPortalPage() {
  const { slug = '' } = useParams()
  const catalog = useQuery({
    queryKey: ['catalog', slug],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_web_catalog', { p_slug: slug })
      if (error) throw error
      return catalogSchema.parse(data)
    },
  })

  const [qty, setQty] = useState<Record<string, number>>({})
  const [form, setForm] = useState(() => ({
    ...readSavedBuyer(slug),
    slot: '',
    date: '',
    payment: '',
    notes: '',
  }))
  const [hadSavedBuyer, setHadSavedBuyer] = useState(() => {
    const saved = readSavedBuyer(slug)
    return Boolean(saved.phone || saved.name || saved.address)
  })
  const [errors, setErrors] = useState<Errors>({})
  const [placed, setPlaced] = useState<PublicOrder | null>(null)
  const [reported, setReported] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)

  function clearError(k: keyof Errors) {
    setErrors((prev) => {
      if (!prev[k]) return prev
      const next = { ...prev }
      delete next[k]
      return next
    })
  }

  function setField(k: keyof typeof form, v: string) {
    setForm((f) => ({ ...f, [k]: v }))
    if (k in errors) clearError(k as keyof Errors)
  }

  function handlePhoneChange(raw: string) {
    const clean = sanitizeVePhone(raw)
    setForm((f) => ({ ...f, phone: clean }))
    if (errors.phone) {
      if (clean.length === 0 || isValidVePhone(clean)) clearError('phone')
    }
  }

  function handleNameChange(raw: string) {
    const clean = sanitizePersonName(raw)
    setForm((f) => ({ ...f, name: clean }))
    if (errors.name && isValidPersonName(clean)) clearError('name')
  }

  function validateFieldOnBlur(field: 'phone' | 'name' | 'address') {
    if (field === 'phone' && form.phone.length > 0) {
      const res = vePhoneSchema.safeParse(form.phone)
      if (!res.success) setErrors((e) => ({ ...e, phone: res.error.issues[0]?.message }))
      else clearError('phone')
    }
    if (field === 'name' && form.name.length > 0) {
      const res = personNameSchema.safeParse(form.name)
      if (!res.success) setErrors((e) => ({ ...e, name: res.error.issues[0]?.message }))
      else clearError('name')
    }
    if (field === 'address' && form.address.length > 0) {
      if (form.address.trim().length < 5) {
        setErrors((e) => ({ ...e, address: 'Escribe la dirección completa (mínimo 5 caracteres)' }))
      } else {
        clearError('address')
      }
    }
  }

  const c = catalog.data
  const today = c?.today ?? ''
  useEffect(() => {
    if (c?.name) document.title = `${c.name} · Pedidos | Llenapp`
  }, [c?.name])

  const effectiveZone = c?.zones.length === 1 ? c.zones[0].id : c?.zones.some((z) => z.id === form.zone) ? form.zone : ''
  const effectiveSlot = c?.slots.length === 1 ? c.slots[0].id : form.slot
  const effectiveDate = form.date || today

  const dates = useMemo(() => (today ? [0, 1, 2].map((d) => addDays(today, d)) : []), [today])
  const totalItems = (c?.products ?? []).reduce((s, p) => s + (qty[p.id] ?? 0), 0)
  const totalUsd = round2((c?.products ?? []).reduce((s, p) => s + p.price_usd * (qty[p.id] ?? 0), 0))

  const step1Done = totalItems > 0
  const step2Done =
    isValidVePhone(form.phone) &&
    isValidPersonName(form.name) &&
    form.address.trim().length >= 5 &&
    ((c?.zones.length ?? 0) === 0 || Boolean(effectiveZone)) &&
    ((c?.slots.length ?? 0) === 0 || Boolean(effectiveSlot))

  const order = useMutation({
    mutationFn: async () => {
      const cleanPhone = sanitizeVePhone(form.phone)
      const cleanName = sanitizePersonName(form.name).trim()
      const { data, error } = await supabase.rpc('place_web_order', {
        p_slug: slug,
        p_phone: cleanPhone,
        p_name: cleanName,
        p_address: form.address.trim(),
        p_zone_id: effectiveZone || null,
        p_slot_id: effectiveSlot || null,
        p_delivery_date: effectiveDate,
        p_items: Object.entries(qty)
          .filter(([, q]) => q > 0)
          .map(([product_id, q]) => ({ product_id, qty: q })),
        p_payment_hint: form.payment || undefined,
        p_notes: form.notes.trim() || undefined,
      })
      if (error) throw error
      return publicOrderSchema.parse(data)
    },
    onSuccess: (res) => {
      writeSavedBuyer(slug, {
        phone: sanitizeVePhone(form.phone),
        name: sanitizePersonName(form.name).trim(),
        address: form.address.trim(),
        zone: effectiveZone,
      })
      setPlaced(res)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const parsed = baseSchema.safeParse({
      ...form,
      zone: effectiveZone,
      slot: effectiveSlot,
      date: effectiveDate,
    })
    const next: Errors = {}
    if (totalUsd <= 0) next.items = 'Agrega al menos un producto para continuar'
    if (!parsed.success) for (const i of parsed.error.issues) next[i.path[0] as keyof Errors] ??= i.message
    if ((c?.zones.length ?? 0) > 0 && !effectiveZone) next.zone = 'Elige tu zona de entrega'
    if ((c?.slots.length ?? 0) > 0 && !effectiveSlot) next.slot = 'Elige el turno de entrega'
    setErrors(next)

    if (Object.keys(next).length > 0) {
      const firstKey = (['items', 'phone', 'name', 'address', 'zone', 'slot'] as const).find((k) => next[k])
      const targetId =
        firstKey === 'items'
          ? 'section-products'
          : firstKey === 'phone'
            ? 'w-phone'
            : firstKey === 'name'
              ? 'w-name'
              : firstKey === 'address'
                ? 'w-address'
                : firstKey === 'zone'
                  ? 'w-zone'
                  : 'w-slot'
      const el = document.getElementById(targetId)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        if ('focus' in el) (el as HTMLElement).focus({ preventScroll: true })
      }
      return
    }
    order.mutate()
  }

  function resetBuyer() {
    clearSavedBuyer(slug)
    setForm((f) => ({ ...f, phone: '', name: '', address: '', zone: '' }))
    setHadSavedBuyer(false)
    setErrors({})
  }

  if (catalog.isPending) {
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-44 rounded-lg" />
        <Skeleton className="h-72 rounded-lg" />
      </main>
    )
  }

  if (catalog.isError || !c) {
    return (
      <main className="flex min-h-svh items-center justify-center px-4 text-center">
        <div className="max-w-sm space-y-3 rounded-lg border bg-card p-6">
          <h1 className="text-lg font-extrabold">Pedidos no disponibles</h1>
          <p className="text-sm text-muted-foreground">
            Esta empresa no existe o no está recibiendo pedidos por la web en este momento.
          </p>
          <Button asChild variant="outline" size="sm">
            <Link to="/">Conocer Llenapp</Link>
          </Button>
        </div>
      </main>
    )
  }

  if (placed) {
    const link = placed.signature ? orderTrackUrl(placed.id, placed.signature) : null
    const companyDigits = c.phone?.replace(/\D/g, '')
    return (
      <main className="mx-auto max-w-lg px-4 py-8">
        <Logo name={c.name} className="mb-6" />
        <div className="rounded-lg border bg-card p-6">
          <div className="flex items-start gap-3">
            <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
              <CheckCircle2 className="size-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-extrabold">¡Pedido recibido!</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Pedido <span className="font-mono font-semibold text-foreground">N° {String(placed.number).padStart(4, '0')}</span>{' '}
                para el {formatDate(placed.delivery_date)}
                {placed.slot ? `, turno ${placed.slot.toLowerCase()}` : ''}. Te avisaremos por WhatsApp.
              </p>
            </div>
          </div>

          <div className="mt-5 flex items-baseline justify-between rounded-md border bg-secondary/50 px-4 py-3">
            <span className="text-xs font-medium text-muted-foreground">Total aproximado</span>
            <div className="text-right">
              <p className="font-display text-xl font-extrabold tabular-nums">{formatUsd(placed.total_usd)}</p>
              {c.rate_ves ? (
                <p className="text-xs text-muted-foreground tabular-nums">{formatVes(round2(placed.total_usd * c.rate_ves))}</p>
              ) : null}
            </div>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Se cobra al entregar o antes por pago móvil con la tasa del día.</p>

          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            {link && (
              <Button asChild className="flex-1">
                <Link to={`/pedido/${placed.id}?s=${placed.signature}`}>Ver estado del pedido</Link>
              </Button>
            )}
            {link && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  navigator.clipboard?.writeText(link).then(() => {
                    setCopiedLink(true)
                    setTimeout(() => setCopiedLink(false), 2500)
                  })
                }}
              >
                {copiedLink ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                {copiedLink ? 'Copiado' : 'Copiar enlace'}
              </Button>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
            <button
              type="button"
              className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              onClick={() => {
                setPlaced(null)
                setReported(false)
                setQty({})
              }}
            >
              Hacer otro pedido
            </button>
            {companyDigits && (
              <a
                href={`https://wa.me/${companyDigits.startsWith('0') ? `58${companyDigits.slice(1)}` : companyDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
              >
                <MessageCircle className="size-3.5" aria-hidden /> Escribir por WhatsApp
              </a>
            )}
          </div>
        </div>

        {placed.signature && !reported && (
          <div className="mt-4">
            <PayOrderCard
              orderId={placed.id}
              signature={placed.signature}
              totalUsd={placed.total_usd}
              rate={c.rate_ves}
              payments={c.payments ?? {}}
              onReported={() => setReported(true)}
            />
          </div>
        )}
        {reported && (
          <p role="status" className="mt-4 flex items-center gap-2 rounded-lg border bg-card p-4 text-sm font-medium text-primary">
            <Check className="size-4 shrink-0" aria-hidden />
            Recibimos tu comprobante. Lo revisamos y te avisamos por WhatsApp.
          </p>
        )}
      </main>
    )
  }

  const phoneValid = isValidVePhone(form.phone)
  const nameValid = isValidPersonName(form.name)

  return (
    <main className="mx-auto max-w-lg px-4 pt-6 pb-36">
      <header className="mb-6 space-y-1.5">
        <Logo name={c.name} />
        <p className="text-sm text-muted-foreground">
          Pide tu agua en menos de un minuto. Pagas al recibir o antes por pago móvil.
        </p>
      </header>

      <form id="order-form" onSubmit={onSubmit} noValidate className="space-y-5">
        {/* Step 1: Products */}
        <section
          id="section-products"
          tabIndex={-1}
          className={cn(
            'rounded-lg border bg-card transition-colors outline-none',
            errors.items && 'border-destructive',
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
            <div className="flex items-center gap-2.5">
              <StepBadge step={1} done={step1Done} />
              <h2 className="text-base font-extrabold">¿Qué necesitas?</h2>
            </div>
            {totalItems > 0 && (
              <span className="rounded-full bg-primary/15 px-2.5 py-0.5 font-mono text-xs font-semibold text-primary tabular-nums">
                {totalItems} {totalItems === 1 ? 'unidad' : 'unidades'}
              </span>
            )}
          </div>
          <ul className="divide-y">
            {c.products.map((p) => {
              const q = qty[p.id] ?? 0
              const lineTotal = round2(p.price_usd * q)
              return (
                <li
                  key={p.id}
                  className={cn(
                    'flex items-center gap-3 px-4 py-3.5 transition-colors',
                    q > 0 && 'bg-primary/[0.05]',
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground">{p.name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                      {formatUsd(p.price_usd)}
                      {c.rate_ves ? ` · ${formatVes(round2(p.price_usd * c.rate_ves))}` : ''}
                    </p>
                    {q > 0 && (
                      <p className="mt-1 font-mono text-xs font-semibold text-primary tabular-nums">
                        Subtotal: {formatUsd(lineTotal)}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Quitar ${p.name}`}
                      disabled={q === 0}
                      onClick={() => {
                        setQty((s) => ({ ...s, [p.id]: Math.max(0, q - 1) }))
                        clearError('items')
                      }}
                      className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-secondary text-foreground transition-colors hover:bg-border disabled:opacity-35"
                    >
                      <Minus className="size-4" aria-hidden />
                    </button>
                    <span
                      className={cn(
                        'w-7 text-center font-mono text-sm font-bold tabular-nums',
                        q > 0 ? 'text-foreground' : 'text-muted-foreground',
                      )}
                      aria-live="polite"
                    >
                      {q}
                    </span>
                    <button
                      type="button"
                      aria-label={`Agregar ${p.name}`}
                      disabled={q >= 50}
                      onClick={() => {
                        setQty((s) => ({ ...s, [p.id]: q + 1 }))
                        clearError('items')
                      }}
                      className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-primary bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-35"
                    >
                      <Plus className="size-4" aria-hidden />
                    </button>
                  </div>
                </li>
              )
            })}
            {c.products.length === 0 && (
              <li className="px-4 py-6 text-center text-sm text-muted-foreground">No hay productos disponibles en este momento.</li>
            )}
          </ul>
          {errors.items && (
            <p role="alert" className="border-t border-destructive/30 bg-destructive-muted/40 px-4 py-2.5 text-xs font-medium text-destructive">
              {errors.items}
            </p>
          )}
        </section>

        {/* Step 2: Delivery details */}
        <section className="space-y-4 rounded-lg border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <StepBadge step={2} done={step2Done} />
              <h2 className="text-base font-extrabold">¿A dónde te lo llevamos?</h2>
            </div>
            {hadSavedBuyer && (
              <button
                type="button"
                onClick={resetBuyer}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                title="Limpiar datos guardados"
              >
                <RotateCcw className="size-3" aria-hidden /> Limpiar
              </button>
            )}
          </div>

          <Field
            id="w-phone"
            label="Celular (WhatsApp)"
            error={errors.phone}
            hint="11 números empezando con 0 (ej: 04121234567)"
            meta={
              <span
                className={cn(
                  'inline-flex items-center gap-1 font-mono text-xs tabular-nums',
                  phoneValid ? 'font-semibold text-success' : 'text-muted-foreground',
                )}
              >
                {phoneValid && <Check className="size-3.5" aria-hidden />}
                {form.phone.length}/11
              </span>
            }
          >
            <Input
              id="w-phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={11}
              className="font-mono tracking-wide tabular-nums"
              placeholder="04121234567"
              value={form.phone}
              onChange={(e) => handlePhoneChange(e.target.value)}
              onBlur={() => validateFieldOnBlur('phone')}
              aria-invalid={!!errors.phone}
              aria-describedby={errors.phone ? 'w-phone-error' : undefined}
            />
          </Field>

          <Field
            id="w-name"
            label="Nombre y apellido"
            error={errors.name}
            hint="Solo letras y espacios, sin números ni signos"
            meta={
              nameValid ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-success">
                  <Check className="size-3.5" aria-hidden /> Listo
                </span>
              ) : null
            }
          >
            <Input
              id="w-name"
              autoComplete="name"
              maxLength={80}
              placeholder="Ej: María Pérez"
              value={form.name}
              onChange={(e) => handleNameChange(e.target.value)}
              onBlur={() => validateFieldOnBlur('name')}
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'w-name-error' : undefined}
            />
          </Field>

          <Field
            id="w-address"
            label="Dirección exacta"
            error={errors.address}
            hint="Calle, casa o edificio y un punto de referencia"
          >
            <Input
              id="w-address"
              autoComplete="street-address"
              maxLength={300}
              placeholder="Ej: Av. Principal, Casa 12, frente a la farmacia"
              value={form.address}
              onChange={(e) => setField('address', e.target.value)}
              onBlur={() => validateFieldOnBlur('address')}
              aria-invalid={!!errors.address}
              aria-describedby={errors.address ? 'w-address-error' : undefined}
            />
          </Field>

          {c.zones.length > 0 && (
            <Field id="w-zone" label="Zona de entrega" error={errors.zone}>
              <Select
                id="w-zone"
                value={effectiveZone}
                onChange={(e) => setField('zone', e.target.value)}
                aria-invalid={!!errors.zone}
                aria-describedby={errors.zone ? 'w-zone-error' : undefined}
              >
                {c.zones.length > 1 && <option value="">Elige tu zona…</option>}
                {c.zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}

          {/* Day: 1-tap segmented buttons (faster than dropdown) */}
          {dates.length > 0 && (
            <div className="space-y-1.5">
              <span className="block text-sm font-medium leading-none">Día de entrega</span>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Día de entrega">
                {dates.map((d, i) => {
                  const selected = effectiveDate === d
                  return (
                    <button
                      key={d}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setField('date', d)}
                      className={cn(
                        'flex h-11 flex-col items-center justify-center rounded-md border px-2 text-xs font-semibold transition-colors',
                        selected
                          ? 'border-primary bg-primary/15 text-primary'
                          : 'border-border bg-secondary text-foreground hover:border-muted-foreground/40',
                      )}
                    >
                      <span>{i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : formatDate(d)}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Slot: 1-tap buttons if <= 4 options, centered Select if more */}
          {c.slots.length > 0 && (
            c.slots.length <= 4 ? (
              <div id="w-slot" tabIndex={-1} className="space-y-1.5 outline-none">
                <span className="block text-sm font-medium leading-none">Turno de entrega</span>
                <div
                  className={cn('grid gap-2', c.slots.length === 1 ? 'grid-cols-1' : 'grid-cols-2')}
                  role="radiogroup"
                  aria-label="Turno de entrega"
                >
                  {c.slots.map((s) => {
                    const selected = effectiveSlot === s.id
                    return (
                      <button
                        key={s.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setField('slot', s.id)}
                        className={cn(
                          'flex h-11 items-center justify-center gap-1.5 rounded-md border px-3 text-sm font-semibold transition-colors',
                          selected
                            ? 'border-primary bg-primary/15 text-primary'
                            : errors.slot
                              ? 'border-destructive bg-secondary text-foreground'
                              : 'border-border bg-secondary text-foreground hover:border-muted-foreground/40',
                        )}
                      >
                        {selected && <Check className="size-3.5 shrink-0" aria-hidden />}
                        <span className="truncate">{s.name}</span>
                      </button>
                    )
                  })}
                </div>
                {errors.slot && (
                  <p id="w-slot-error" role="alert" className="text-xs font-medium text-destructive">
                    {errors.slot}
                  </p>
                )}
              </div>
            ) : (
              <Field id="w-slot" label="Turno de entrega" error={errors.slot}>
                <Select
                  id="w-slot"
                  value={effectiveSlot}
                  onChange={(e) => setField('slot', e.target.value)}
                  aria-invalid={!!errors.slot}
                  aria-describedby={errors.slot ? 'w-slot-error' : undefined}
                >
                  <option value="">Elige el turno…</option>
                  {c.slots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )
          )}
        </section>

        {/* Step 3: Payment & Notes */}
        <section className="space-y-4 rounded-lg border bg-card p-4">
          <div className="flex items-center gap-2.5">
            <StepBadge step={3} done={Boolean(form.payment)} />
            <div>
              <h2 className="text-base font-extrabold">Pago y detalles</h2>
              <p className="text-xs text-muted-foreground">Opcional — también puedes decidir al recibir</p>
            </div>
          </div>

          <Field id="w-pay" label="¿Cómo vas a pagar?">
            <Select id="w-pay" value={form.payment} onChange={(e) => setField('payment', e.target.value)}>
              <option value="">Decidir al recibir</option>
              {Object.entries(PAYMENT_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>

          <Field id="w-notes" label="Nota para el repartidor (opcional)">
            <Input
              id="w-notes"
              placeholder="Ej: Tocar timbre 2B, llevo billete de $20"
              value={form.notes}
              onChange={(e) => setField('notes', e.target.value)}
              maxLength={300}
            />
          </Field>
        </section>

        {c.phone && (
          <p className="text-center text-xs text-muted-foreground">
            ¿Dudas? Escríbenos al{' '}
            <span className="font-mono font-medium text-foreground tabular-nums">
              {formatPhone(c.phone.replace(/^\+/, ''))}
            </span>
          </p>
        )}
        <p className="flex items-center justify-center gap-1.5 pt-1 text-xs text-muted-foreground">
          <span>Con tecnología</span>
          <Link to="/" className="text-foreground hover:opacity-90">
            <LlenappWordmark size="sm" />
          </Link>
        </p>
      </form>

      {/* Sticky summary & CTA bar */}
      <div className="fixed inset-x-0 bottom-0 border-t bg-background/95 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)] backdrop-blur-sm">
        <div className="mx-auto max-w-lg space-y-2">
          <ErrorText>{order.isError ? toSpanishError(order.error) : null}</ErrorText>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <p className="font-display text-xl font-extrabold tabular-nums">{formatUsd(totalUsd)}</p>
                {totalItems > 0 && (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    ({totalItems} {totalItems === 1 ? 'art.' : 'arts.'})
                  </span>
                )}
              </div>
              {c.rate_ves ? (
                <p className="text-xs text-muted-foreground tabular-nums">{formatVes(round2(totalUsd * c.rate_ves))}</p>
              ) : null}
            </div>
            <Button
              type="submit"
              form="order-form"
              size="pos"
              className="h-12 rounded-xl px-6 font-bold"
              disabled={order.isPending}
              aria-busy={order.isPending}
            >
              {order.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Hacer pedido
            </Button>
          </div>
        </div>
      </div>
    </main>
  )
}
