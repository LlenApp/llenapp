import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Droplets,
  Loader2,
  MapPin,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Truck,
  Upload,
  User,
} from 'lucide-react'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorText, Field, Select } from '@/components/Field'
import { LlenappWordmark, Logo } from '@/components/Logo'
import { formatDate, formatUsd, formatVes, PAYMENT_LABELS, round2 } from '@/lib/format'
import { formatPhone, orderTrackUrl, publicOrderSchema, reportPayment, type PublicOrder } from '@/lib/orders'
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
import { CopyLine, PayOrderCard } from './PayOrderCard'
import { PortalCustomerAccount } from './PortalCustomerAccount'
import { PortalPrivacyNotice } from './PortalPrivacyNotice'
import { usePortalCustomer, type PortalProfile } from './usePortalCustomer'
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
        'inline-flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-extrabold tabular-nums transition-colors',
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
  const account = usePortalCustomer(slug)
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
    otherZone: '',
    slot: '',
    date: '',
    payment: '',
    notes: '',
  }))
  const [hadSavedBuyer, setHadSavedBuyer] = useState(() => {
    const saved = readSavedBuyer(slug)
    return Boolean(saved.phone || saved.name || saved.address)
  })
  const [alternateAddress, setAlternateAddress] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [placed, setPlaced] = useState<PublicOrder | null>(null)
  const [reported, setReported] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  // Paid before delivery: reference and capture travel with the order itself.
  const [payRef, setPayRef] = useState('')
  const [payFile, setPayFile] = useState<File | null>(null)
  const [payError, setPayError] = useState<string | null>(null)
  const [reportError, setReportError] = useState<string | null>(null)
  const profile = account.session ? account.profile.data ?? null : null
  const [appliedProfile, setAppliedProfile] = useState<PortalProfile | null>(null)
  if (profile !== appliedProfile) {
    setAppliedProfile(profile)
    setForm((f) => ({
      ...f, name: profile?.name ?? '', phone: sanitizeVePhone(profile?.phone ?? ''),
      address: profile?.address ?? '', zone: profile?.zone_id ?? '', otherZone: '',
    }))
    setAlternateAddress(false)
    setErrors({})
  }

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

  const isOtherZone = form.zone === '__other__'
  const effectiveZone = isOtherZone
    ? '__other__'
    : c?.zones.length === 1
      ? c.zones[0].id
      : c?.zones.some((z) => z.id === form.zone)
        ? form.zone
        : ''
  const effectiveSlot = c?.slots.length === 1 ? c.slots[0].id : form.slot
  const effectiveDate = form.date || today

  const dates = useMemo(() => (today ? [0, 1, 2].map((d) => addDays(today, d)) : []), [today])
  const totalItems = (c?.products ?? []).reduce((s, p) => s + (qty[p.id] ?? 0), 0)
  const totalUsd = round2((c?.products ?? []).reduce((s, p) => s + p.price_usd * (qty[p.id] ?? 0), 0))

  const phoneValid = isValidVePhone(form.phone)
  const nameValid = isValidPersonName(form.name)
  const addressValid = form.address.trim().length >= 5
  const zoneValid =
    (c?.zones.length ?? 0) === 0 || (isOtherZone ? form.otherZone.trim().length >= 2 : Boolean(effectiveZone))
  const slotValid = (c?.slots.length ?? 0) === 0 || Boolean(effectiveSlot)

  const step1Done = totalItems > 0
  const step2Done = phoneValid && nameValid && addressValid && zoneValid && slotValid
  const readinessPct = Math.round(
    (([step1Done, phoneValid, nameValid, addressValid, zoneValid && slotValid].filter(Boolean).length) / 5) * 100,
  )

  const order = useMutation({
    mutationFn: async () => {
      const cleanPhone = sanitizeVePhone(form.phone)
      const cleanName = sanitizePersonName(form.name).trim()
      const extraSector = isOtherZone && form.otherZone.trim() ? `Sector: ${form.otherZone.trim()}` : ''
      const combinedNotes = [extraSector, form.notes.trim()].filter(Boolean).join(' · ')
      const portalOrder = !!account.session
      const { data, error } = await (portalOrder ? account.client : supabase).rpc('place_web_order', {
        p_slug: slug,
        p_phone: cleanPhone,
        p_name: cleanName,
        p_address: form.address.trim(),
        // "__other__" is NEVER saved into delivery_zones (prevents duplicate/misspelled zones in DB)
        p_zone_id: isOtherZone ? null : effectiveZone || null,
        p_slot_id: effectiveSlot || null,
        p_delivery_date: effectiveDate,
        p_items: Object.entries(qty)
          .filter(([, q]) => q > 0)
          .map(([product_id, q]) => ({ product_id, qty: q })),
        p_payment_hint: form.payment || undefined,
        p_notes: combinedNotes || undefined,
      })
      if (error) throw error
      const placedOrder = publicOrderSchema.parse(data)

      // The order is saved no matter what; the payment report is a second step.
      let reportedOk = false
      let reportFailure: string | null = null
      const prepaid = form.payment === 'mobile_payment' || form.payment === 'usdt'
      if (prepaid && (payRef.trim() || payFile) && placedOrder.signature) {
        const amount =
          form.payment === 'usdt'
            ? String(placedOrder.total_usd)
            : c?.rate_ves
              ? String(round2(placedOrder.total_usd * c.rate_ves))
              : ''
        if (amount) {
          try {
            await reportPayment({
              orderId: placedOrder.id,
              signature: placedOrder.signature,
              method: form.payment as 'mobile_payment' | 'usdt',
              amount: amount.replace('.', ','),
              reference: payRef.trim(),
              file: payFile,
            })
            reportedOk = true
          } catch (e) {
            reportFailure = e instanceof Error ? e.message : 'No se pudo enviar el comprobante.'
          }
        }
      }
      return { placedOrder, reportedOk, reportFailure, portalOrder }
    },
    onSuccess: ({ placedOrder: res, reportedOk, reportFailure, portalOrder }) => {
      setReported(reportedOk)
      setReportError(reportFailure ? `Tu pedido quedó registrado, pero el comprobante no se envió: ${reportFailure} Intenta de nuevo abajo.` : null)
      setPayRef('')
      setPayFile(null)
      if (!portalOrder) {
        const phone = sanitizeVePhone(form.phone)
        const saved = readSavedBuyer(slug)
        const keepSavedAddress = alternateAddress && saved.phone === phone
        writeSavedBuyer(slug, {
          phone,
          name: sanitizePersonName(form.name).trim(),
          address: keepSavedAddress ? saved.address : form.address.trim(),
          zone: keepSavedAddress ? saved.zone : (isOtherZone ? '' : effectiveZone),
        })
      }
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
    if (isOtherZone && form.otherZone.trim().length < 2) next.zone = 'Escribe el nombre de tu sector (sin crear una zona nueva)'
    if ((c?.slots.length ?? 0) > 0 && !effectiveSlot) next.slot = 'Elige el turno de entrega'
    setErrors(next)

    // Optional capture/reference of a payment made before delivery.
    const ref = payRef.trim()
    let payProblem: string | null = null
    if (form.payment === 'mobile_payment' && ref && !/^[0-9]{4,20}$/.test(ref)) payProblem = 'La referencia del pago móvil lleva solo números (mínimo 4).'
    else if (form.payment === 'usdt' && ref && !/^[0-9A-Za-z-]{4,30}$/.test(ref)) payProblem = 'La referencia solo lleva números o letras (mínimo 4).'
    else if (payFile && payFile.size > 5 * 1024 * 1024) payProblem = 'El capture pesa más de 5 MB. Envía una captura de pantalla.'
    setPayError(payProblem)
    if (payProblem && Object.keys(next).length === 0) {
      document.getElementById('w-pay-ref')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }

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
    setForm((f) => ({ ...f, phone: '', name: '', address: '', zone: '', otherZone: '' }))
    setHadSavedBuyer(false)
    setAlternateAddress(false)
    setErrors({})
  }

  function switchAddress() {
    const saved = profile ? { address: profile.address, zone: profile.zone_id ?? '' } : readSavedBuyer(slug)
    setForm((f) => ({
      ...f,
      address: alternateAddress ? saved.address : '',
      zone: alternateAddress ? saved.zone : '',
      otherZone: '',
    }))
    clearError('address')
    clearError('zone')
    setAlternateAddress(!alternateAddress)
  }

  if (catalog.isPending) {
    return (
      <main className="mx-auto max-w-xl space-y-5 px-4 py-8">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-44 rounded-2xl" />
        <Skeleton className="h-72 rounded-2xl" />
      </main>
    )
  }

  if (catalog.isError || !c) {
    return (
      <main className="flex min-h-svh items-center justify-center px-4 text-center">
        <div className="max-w-sm space-y-3 rounded-2xl border bg-card p-6">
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
      <main className="mx-auto max-w-xl px-4 py-8">
        <Logo name={c.name} className="mb-6" />
        <div className="rounded-2xl border bg-card p-6">
          <div className="flex items-start gap-3.5">
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary-text">
              <CheckCircle2 className="size-6" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-semibold tracking-wider text-primary-text uppercase">
                Pedido N° {String(placed.number).padStart(4, '0')}
              </p>
              <h1 className="mt-0.5 text-2xl font-extrabold">¡Pedido recibido!</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Programado para el <strong className="text-foreground">{formatDate(placed.delivery_date)}</strong>
                {placed.slot ? `, turno ${placed.slot.toLowerCase()}` : ''}. Te avisaremos por WhatsApp.
              </p>
            </div>
          </div>

          <div className="mt-5 flex items-baseline justify-between rounded-xl border bg-secondary/60 px-4 py-3.5">
            <span className="text-xs font-medium text-muted-foreground">Total aproximado</span>
            <div className="text-right">
              <p className="font-display text-2xl font-extrabold tabular-nums">{formatUsd(placed.total_usd)}</p>
              {c.rate_ves ? (
                <p className="font-mono text-xs text-muted-foreground tabular-nums">
                  {formatVes(round2(placed.total_usd * c.rate_ves))}
                </p>
              ) : null}
            </div>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Se cobra al entregar o antes por pago móvil con la tasa del día.</p>

          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            {link && (
              <Button asChild className="h-11 flex-1 font-bold">
                <Link to={`/pedido/${placed.id}?s=${placed.signature}`}>Ver estado del pedido</Link>
              </Button>
            )}
            {link && (
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => {
                  navigator.clipboard?.writeText(link).then(() => {
                    setCopiedLink(true)
                    setTimeout(() => setCopiedLink(false), 2500)
                  })
                }}
              >
                {copiedLink ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                {copiedLink ? 'Enlace copiado' : 'Copiar enlace'}
              </Button>
            )}
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
            <button
              type="button"
              className="text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              onClick={() => {
                setPlaced(null)
                setReported(false)
                setReportError(null)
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
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-text hover:underline"
              >
                <MessageCircle className="size-3.5" aria-hidden /> Escribir por WhatsApp
              </a>
            )}
          </div>
        </div>

        {reportError && !reported && (
          <p role="alert" className="mt-4 rounded-2xl border border-warning/40 bg-warning-muted p-4 text-sm text-warning">{reportError}</p>
        )}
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
          <p role="status" className="mt-4 flex items-center gap-2 rounded-2xl border bg-card p-4 text-sm font-medium text-primary-text">
            <Check className="size-4 shrink-0" aria-hidden />
            Recibimos tu comprobante. Lo revisamos y te avisamos por WhatsApp.
          </p>
        )}
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-xl px-5 pt-[calc(1.25rem+max(env(safe-area-inset-top,0px),env(titlebar-area-height,0px)))] pb-36">
      {/* Hero Header Card */}
      <header className="mb-5 overflow-hidden rounded-3xl border border-border/80 bg-card">
        <div className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Logo name={c.name} />
            {slug === 'demo-llenapp' && (
              <p className="mt-2 text-sm font-semibold text-primary-text">Demo pública. Usa datos ficticios. Los pedidos de prueba no generan cobros ni entregas reales.</p>
            )}
            <div className="flex items-center gap-2">
              <span className="pill-gloss inline-flex items-center gap-1.5 rounded-full bg-success-solid px-2.5 py-1 text-[11px] font-semibold">
                <span className="size-1.5 rounded-full bg-white" aria-hidden />
                Pedidos abiertos
              </span>
              {c.rate_ves ? (
                <span className="rounded-full border border-border bg-secondary px-2.5 py-1 font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
                  BCV · {formatVes(c.rate_ves)}
                </span>
              ) : null}
            </div>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Haz tu pedido en menos de un minuto. Pagas al recibir o antes por pago móvil.
          </p>

          <div className="mt-3.5 flex flex-wrap gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-secondary px-2.5 py-1">
              <Truck className="size-3.5 text-primary-text" aria-hidden /> Entrega directa a tu puerta
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md bg-secondary px-2.5 py-1">
              <Sparkles className="size-3.5 text-primary-text" aria-hidden /> También puedes pedir como invitado
            </span>
          </div>
        </div>

        {/* Live liquid-fill progress bar */}
        <div className="border-t bg-secondary/40 px-5 py-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium">
            <span className="tracking-wider text-muted-foreground uppercase">Progreso del pedido</span>
            <span className="font-mono font-semibold text-foreground tabular-nums">{readinessPct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-300"
              style={{ width: `${Math.max(readinessPct, 6)}%` }}
            />
          </div>
        </div>
      </header>

      <PortalCustomerAccount account={account} slug={slug} zones={c.zones} />

      <form id="order-form" onSubmit={onSubmit} noValidate className="space-y-5">
        {/* Step 1: Products */}
        <section
          id="section-products"
          tabIndex={-1}
          className={cn(
            'overflow-hidden rounded-2xl border bg-card transition-colors outline-none',
            errors.items && 'border-destructive',
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <StepBadge step={1} done={step1Done} />
              <div>
                <h2 className="text-base font-extrabold leading-tight">¿Qué necesitas?</h2>
                <p className="text-xs text-muted-foreground">Toca para agregar a tu pedido</p>
              </div>
            </div>
            {totalItems > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-1 font-mono text-xs font-semibold text-primary-text tabular-nums">
                <ShoppingBag className="size-3" aria-hidden />
                {totalItems}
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
                    'flex items-center gap-3.5 px-5 py-4 transition-colors',
                    q > 0 && 'bg-primary/[0.05]',
                  )}
                >
                  <span
                    className={cn(
                      'inline-flex size-10 shrink-0 items-center justify-center rounded-xl border transition-colors',
                      q > 0
                        ? 'border-primary/40 bg-primary/15 text-primary-text'
                        : 'border-border bg-secondary text-muted-foreground',
                    )}
                    aria-hidden
                  >
                    <Droplets className="size-4" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-snug text-foreground">{p.name}</p>
                    <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-xs tabular-nums">
                      <span className="font-mono font-semibold text-foreground">{formatUsd(p.price_usd)}</span>
                      {c.rate_ves ? (
                        <span className="font-mono text-muted-foreground">{formatVes(round2(p.price_usd * c.rate_ves))}</span>
                      ) : null}
                    </p>
                    {q > 0 && (
                      <p className="mt-1 font-mono text-xs font-semibold text-primary-text tabular-nums">
                        {q} × {formatUsd(p.price_usd)} = {formatUsd(lineTotal)}
                      </p>
                    )}
                  </div>

                  {q === 0 ? (
                    <button
                      type="button"
                      aria-label={`Agregar ${p.name}`}
                      onClick={() => {
                        setQty((s) => ({ ...s, [p.id]: 1 }))
                        clearError('items')
                      }}
                      className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3.5 text-xs font-bold text-primary-text transition-colors hover:bg-primary hover:text-primary-foreground"
                    >
                      <Plus className="size-3.5" aria-hidden />
                      Agregar
                    </button>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-secondary p-1">
                      <button
                        type="button"
                        aria-label={`Quitar ${p.name}`}
                        onClick={() => {
                          setQty((s) => ({ ...s, [p.id]: Math.max(0, q - 1) }))
                          clearError('items')
                        }}
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-card text-foreground transition-colors hover:bg-border"
                      >
                        <Minus className="size-3.5" aria-hidden />
                      </button>
                      <span
                        className="w-6 text-center font-mono text-sm font-bold text-foreground tabular-nums"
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
                        className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-35"
                      >
                        <Plus className="size-3.5" aria-hidden />
                      </button>
                    </div>
                  )}
                </li>
              )
            })}
            {c.products.length === 0 && (
              <li className="px-5 py-6 text-center text-sm text-muted-foreground">No hay productos disponibles en este momento.</li>
            )}
          </ul>
          {errors.items && (
            <p role="alert" className="border-t border-destructive/30 bg-destructive-muted/40 px-5 py-2.5 text-xs font-medium text-destructive">
              {errors.items}
            </p>
          )}
        </section>

        {/* Step 2: Delivery details */}
        <section className="space-y-4 rounded-2xl border bg-card p-5">
          <div className="flex items-center justify-between gap-2 border-b pb-3.5">
            <div className="flex items-center gap-2.5">
              <StepBadge step={2} done={step2Done} />
              <div>
                <h2 className="text-base font-extrabold leading-tight">¿A dónde te lo llevamos?</h2>
                <p className="text-xs text-muted-foreground">
                  {account.session ? 'La dirección del pedido se puede cambiar sin modificar tu perfil.' : 'Como invitado, tus datos quedan guardados en este dispositivo.'}
                </p>
              </div>
            </div>
            {hadSavedBuyer && !account.session && (
              <button
                type="button"
                onClick={resetBuyer}
                className="inline-flex items-center gap-1 rounded-md border border-border bg-secondary px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                title="Limpiar datos guardados"
              >
                <RotateCcw className="size-3" aria-hidden /> Limpiar
              </button>
            )}
          </div>

          <PortalPrivacyNotice />

          {(profile || (hadSavedBuyer && !account.session)) && (
            <Button type="button" variant="outline" size="sm" onClick={switchAddress}>
              {alternateAddress ? 'Usar dirección guardada' : 'Usar otra dirección para este pedido'}
            </Button>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              id="w-phone"
              label="Celular (WhatsApp)"
              error={errors.phone}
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
              <div className="relative flex items-center">
                <Phone className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground" aria-hidden />
                <Input
                  id="w-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  className="pl-10 font-mono tracking-wide tabular-nums"
                  placeholder="04121234567"
                  value={form.phone}
                  readOnly={!!profile}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  onBlur={() => validateFieldOnBlur('phone')}
                  aria-invalid={!!errors.phone}
                  aria-describedby={errors.phone ? 'w-phone-error' : undefined}
                />
              </div>
            </Field>

            <Field
              id="w-name"
              label="Nombre y apellido"
              error={errors.name}
              meta={
                nameValid ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-success">
                    <Check className="size-3.5" aria-hidden /> Listo
                  </span>
                ) : null
              }
            >
              <div className="relative flex items-center">
                <User className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground" aria-hidden />
                <Input
                  id="w-name"
                  autoComplete="name"
                  maxLength={80}
                  className="pl-10"
                  placeholder="Ej: María Pérez"
                  value={form.name}
                  onChange={(e) => handleNameChange(e.target.value)}
                  onBlur={() => validateFieldOnBlur('name')}
                  aria-invalid={!!errors.name}
                  aria-describedby={errors.name ? 'w-name-error' : undefined}
                />
              </div>
            </Field>
          </div>

          <Field
            id="w-address"
            label="Dirección exacta"
            error={errors.address}
          >
            <div className="relative flex items-center">
              <MapPin className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground" aria-hidden />
              <Input
                id="w-address"
                autoComplete="street-address"
                maxLength={300}
                className="pl-10"
                placeholder="Ej: Av. Principal, Casa 12, frente a la farmacia"
                value={form.address}
                onChange={(e) => setField('address', e.target.value)}
                onBlur={() => validateFieldOnBlur('address')}
                aria-invalid={!!errors.address}
                aria-describedby={errors.address ? 'w-address-error' : undefined}
              />
            </div>
          </Field>

          {c.zones.length > 0 && (
            <div className="space-y-3">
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
                  <option value="__other__">Otra zona (mi sector no aparece)</option>
                </Select>
              </Field>
              {isOtherZone && (
                <Field
                  id="w-other-zone"
                  label="¿Cuál es tu sector?"
                >
                  <Input
                    id="w-other-zone"
                    maxLength={60}
                    placeholder="Ej: Urb. El Bosque"
                    value={form.otherZone}
                    onChange={(e) => {
                      setField('otherZone', e.target.value)
                      if (errors.zone) clearError('zone')
                    }}
                  />
                </Field>
              )}
            </div>
          )}

          {/* Day: 1-tap segmented buttons */}
          {dates.length > 0 && (
            <div className="space-y-2">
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
                        'flex h-11 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-semibold transition-colors',
                        selected
                          ? 'border-primary bg-primary/15 text-primary-text'
                          : 'border-border bg-secondary text-foreground hover:border-muted-foreground/40',
                      )}
                    >
                      {selected && <Check className="size-3.5 shrink-0" aria-hidden />}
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
              <div id="w-slot" tabIndex={-1} className="space-y-2 outline-none">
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
                          'flex h-11 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition-colors',
                          selected
                            ? 'border-primary bg-primary/15 text-primary-text'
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
        <section className="space-y-4 rounded-2xl border bg-card p-5">
          <div className="flex items-center gap-2.5 border-b pb-3.5">
            <StepBadge step={3} done={Boolean(form.payment)} />
            <div>
              <h2 className="text-base font-extrabold leading-tight">Pago y detalles</h2>
              <p className="text-xs text-muted-foreground">Opcional — también puedes decidir al recibir</p>
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-medium leading-none">¿Cómo vas a pagar?</span>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="¿Cómo vas a pagar?">
              <button
                type="button"
                role="radio"
                aria-checked={form.payment === ''}
                onClick={() => setField('payment', '')}
                className={cn(
                  'inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors',
                  form.payment === ''
                    ? 'border-primary bg-primary/15 text-primary-text'
                    : 'border-border bg-secondary text-foreground hover:border-muted-foreground/40',
                )}
              >
                {form.payment === '' && <Check className="size-3.5" aria-hidden />}
                Decidir al recibir
              </button>
              {Object.entries(PAYMENT_LABELS).map(([k, v]) => {
                const selected = form.payment === k
                return (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setField('payment', k)}
                    className={cn(
                      'inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors',
                      selected
                        ? 'border-primary bg-primary/15 text-primary-text'
                        : 'border-border bg-secondary text-foreground hover:border-muted-foreground/40',
                    )}
                  >
                    {selected && <Check className="size-3.5" aria-hidden />}
                    {v}
                  </button>
                )
              })}
            </div>
          </div>

          {(form.payment === 'mobile_payment' || form.payment === 'usdt') && (
            <div className="space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4">
              <div>
                <p className="text-sm font-bold">¿Ya pagaste? Envía el comprobante con tu pedido</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Opcional. Si prefieres, paga después y lo envías desde el seguimiento.</p>
              </div>
              {form.payment === 'mobile_payment' && c.payments?.mobile_phone && c.payments?.mobile_bank && (
                <div className="divide-y rounded-xl border bg-card px-3">
                  <CopyLine label="Pago móvil · banco" value={c.payments.mobile_bank} />
                  <CopyLine label="Teléfono" value={c.payments.mobile_phone} />
                  {c.payments.mobile_id && <CopyLine label="Cédula o RIF" value={c.payments.mobile_id} />}
                </div>
              )}
              {form.payment === 'usdt' && c.payments?.binance && (
                <div className="rounded-xl border bg-card px-3">
                  <CopyLine label="Binance (USDT)" value={c.payments.binance} />
                </div>
              )}
              <p className="text-sm">
                A pagar:{' '}
                <b className="tabular-nums">
                  {form.payment === 'usdt' ? `${formatUsd(totalUsd)} en USDT` : c.rate_ves ? formatVes(round2(totalUsd * c.rate_ves)) : formatUsd(totalUsd)}
                </b>
              </p>
              <Field id="w-pay-ref" label="Referencia del pago" hint="Los últimos dígitos que salen en tu banco">
                <Input
                  id="w-pay-ref"
                  inputMode={form.payment === 'usdt' ? 'text' : 'numeric'}
                  className="font-mono"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value.replace(/\s/g, '').slice(0, 30))}
                />
              </Field>
              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-primary/40 bg-card px-3 py-3 text-sm transition-colors hover:bg-secondary">
                <Upload className="size-4 shrink-0 text-primary-text" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{payFile ? payFile.name : 'Subir capture del pago'}</span>
                {payFile && (
                  <button
                    type="button"
                    className="text-xs font-semibold text-muted-foreground hover:text-foreground"
                    onClick={(e) => {
                      e.preventDefault()
                      setPayFile(null)
                    }}
                  >
                    Quitar
                  </button>
                )}
                <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => setPayFile(e.target.files?.[0] ?? null)} />
              </label>
              <ErrorText>{payError}</ErrorText>
            </div>
          )}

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

      {/* Floating Dock Summary & CTA */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 px-4 pb-[max(env(safe-area-inset-bottom),14px)]">
        <div className="pointer-events-auto mx-auto max-w-xl rounded-2xl border border-border bg-card/95 px-4 py-3 shadow-e2 backdrop-blur-md">
          <ErrorText>{order.isError ? toSpanishError(order.error) : null}</ErrorText>
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-display text-2xl font-extrabold leading-none tabular-nums">{formatUsd(totalUsd)}</p>
              {(c.rate_ves || totalItems > 0) && (
                <p className="mt-1 truncate font-mono text-[11px] whitespace-nowrap text-muted-foreground tabular-nums">
                  {c.rate_ves ? formatVes(round2(totalUsd * c.rate_ves)) : ''}
                  {c.rate_ves && totalItems > 0 ? ' · ' : ''}
                  {totalItems > 0 ? `${totalItems} ${totalItems === 1 ? 'ud.' : 'uds.'}` : ''}
                </p>
              )}
            </div>
            <Button
              type="submit"
              form="order-form"
              size="pos"
              className="bg-corriente h-12 shrink-0 rounded-full px-5 font-bold text-white hover:bg-transparent hover:brightness-110 disabled:bg-none sm:px-7"
              disabled={order.isPending}
              aria-busy={order.isPending}
            >
              {order.isPending ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <>
                  Hacer pedido
                  <ArrowRight className="size-4" aria-hidden />
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </main>
  )
}
