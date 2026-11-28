import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Loader2, Minus, Plus } from 'lucide-react'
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
  phone: z
    .string()
    .transform((v) => v.replace(/\D/g, ''))
    .pipe(z.string().regex(/^(0?4(12|14|16|24|26|22)\d{7}|584(12|14|16|24|26|22)\d{7})$/, 'Escribe tu celular, por ejemplo 0412 123 4567')),
  name: z.string().trim().min(2, 'Escribe tu nombre').max(80),
  address: z.string().trim().min(5, 'Escribe la dirección completa').max(300),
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
      phone: parsed.phone ?? '',
      name: parsed.name ?? '',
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

type Errors = Partial<Record<keyof z.input<typeof baseSchema> | 'items', string>>

function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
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
  const [errors, setErrors] = useState<Errors>({})
  const [placed, setPlaced] = useState<PublicOrder | null>(null)
  const [reported, setReported] = useState(false)
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }))

  const c = catalog.data
  const today = c?.today ?? ''
  useEffect(() => {
    if (c?.name) document.title = `${c.name} · Pedidos | Llenapp`
  }, [c?.name])

  const effectiveZone = c?.zones.length === 1 ? c.zones[0].id : c?.zones.some((z) => z.id === form.zone) ? form.zone : ''
  const effectiveSlot = c?.slots.length === 1 ? c.slots[0].id : form.slot

  const dates = useMemo(() => (today ? [0, 1, 2].map((d) => addDays(today, d)) : []), [today])
  const totalUsd = round2((c?.products ?? []).reduce((s, p) => s + p.price_usd * (qty[p.id] ?? 0), 0))

  const order = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('place_web_order', {
        p_slug: slug,
        p_phone: form.phone,
        p_name: form.name,
        p_address: form.address,
        p_zone_id: effectiveZone || null,
        p_slot_id: effectiveSlot || null,
        p_delivery_date: form.date || today,
        p_items: Object.entries(qty)
          .filter(([, q]) => q > 0)
          .map(([product_id, q]) => ({ product_id, qty: q })),
        p_payment_hint: form.payment || undefined,
        p_notes: form.notes || undefined,
      })
      if (error) throw error
      return publicOrderSchema.parse(data)
    },
    onSuccess: (res) => {
      writeSavedBuyer(slug, { phone: form.phone, name: form.name, address: form.address, zone: effectiveZone })
      setPlaced(res)
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const parsed = baseSchema.safeParse({
      ...form,
      zone: effectiveZone,
      slot: effectiveSlot,
      date: form.date || today,
    })
    const next: Errors = {}
    if (!parsed.success) for (const i of parsed.error.issues) next[i.path[0] as keyof Errors] ??= i.message
    if ((c?.zones.length ?? 0) > 0 && !effectiveZone) next.zone = 'Elige la zona'
    if ((c?.slots.length ?? 0) > 0 && !effectiveSlot) next.slot = 'Elige el turno'
    if (totalUsd <= 0) next.items = 'Elige al menos un producto'
    setErrors(next)
    if (Object.keys(next).length === 0) order.mutate()
  }

  if (catalog.isPending) {
    return (
      <main className="mx-auto max-w-lg space-y-4 px-4 py-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40" />
        <Skeleton className="h-64" />
      </main>
    )
  }

  if (catalog.isError || !c) {
    return (
      <main className="flex min-h-svh items-center justify-center px-4 text-center">
        <div className="max-w-sm space-y-3">
          <h1 className="text-lg font-semibold">Pedidos no disponibles</h1>
          <p className="text-sm text-muted-foreground">Esta empresa no existe o no está recibiendo pedidos por la web en este momento.</p>
          <Button asChild variant="outline" size="sm">
            <Link to="/">Conocer Llenapp</Link>
          </Button>
        </div>
      </main>
    )
  }

  if (placed) {
    const link = placed.signature ? orderTrackUrl(placed.id, placed.signature) : null
    return (
      <main className="mx-auto max-w-lg px-4 py-10">
        <Logo name={c.name} className="mb-6" />
        <div className="rounded-lg border bg-card p-6">
          <h1 className="text-lg font-semibold">¡Pedido recibido!</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pedido N° <span className="tabular-nums">{String(placed.number).padStart(4, '0')}</span> para el {formatDate(placed.delivery_date)}
            {placed.slot ? `, turno ${placed.slot.toLowerCase()}` : ''}. Te avisaremos por WhatsApp.
          </p>
          <p className="mt-4 text-xl font-semibold">{formatUsd(placed.total_usd)}</p>
          <p className="text-xs text-muted-foreground">Total aproximado. Se cobra al entregar con la tasa del día.</p>
          {link && (
            <Button asChild className="mt-6 w-full">
              <Link to={`/pedido/${placed.id}?s=${placed.signature}`}>Ver estado del pedido</Link>
            </Button>
          )}
          <p className="mt-3 text-xs text-muted-foreground">Guarda esta página o el enlace para ver cuándo sale tu pedido.</p>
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
          <p role="status" className="mt-4 rounded-lg border bg-card p-4 text-sm">
            Recibimos tu comprobante. Lo revisamos y te avisamos por WhatsApp.
          </p>
        )}
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-lg px-4 pt-6 pb-32">
      <Logo name={c.name} className="mb-1" />
      <p className="mb-6 text-sm text-muted-foreground">Pide tu agua y te la llevamos. Pagas al recibir o antes por pago móvil.</p>

      <form id="order-form" onSubmit={onSubmit} noValidate className="space-y-6">
        <section className="rounded-lg border bg-card">
          <h2 className="border-b px-4 py-3 text-base font-bold">¿Qué necesitas?</h2>
          <ul className="divide-y">
            {c.products.map((p) => {
              const q = qty[p.id] ?? 0
              return (
                <li key={p.id} className="flex items-center gap-3 px-4 py-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{p.name}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {formatUsd(p.price_usd)}
                      {c.rate_ves ? ` · ${formatVes(round2(p.price_usd * c.rate_ves))}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Quitar ${p.name}`}
                    disabled={q === 0}
                    onClick={() => setQty((s) => ({ ...s, [p.id]: Math.max(0, q - 1) }))}
                    className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-border text-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
                  >
                    <Minus className="size-4" aria-hidden />
                  </button>
                  <span className="w-6 text-center text-sm font-semibold tabular-nums" aria-live="polite">{q}</span>
                  <button
                    type="button"
                    aria-label={`Agregar ${p.name}`}
                    disabled={q >= 50}
                    onClick={() => setQty((s) => ({ ...s, [p.id]: q + 1 }))}
                    className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-primary bg-primary/10 text-primary transition-colors hover:bg-primary hover:text-primary-foreground disabled:opacity-40"
                  >
                    <Plus className="size-4" aria-hidden />
                  </button>
                </li>
              )
            })}
            {c.products.length === 0 && <li className="px-4 py-4 text-sm text-muted-foreground">No hay productos disponibles.</li>}
          </ul>
          {errors.items && <p className="px-4 pb-3 text-xs text-destructive">{errors.items}</p>}
        </section>

        <section className="space-y-4 rounded-lg border bg-card p-4">
          <h2 className="text-base font-bold">¿A dónde te lo llevamos?</h2>
          <Field id="w-phone" label="Celular (WhatsApp)" error={errors.phone}>
            <Input id="w-phone" inputMode="tel" autoComplete="tel" className="tabular-nums" placeholder="0412 123 4567"
              value={form.phone} onChange={(e) => set('phone', e.target.value)} aria-invalid={!!errors.phone} />
          </Field>
          <Field id="w-name" label="Nombre" error={errors.name}>
            <Input id="w-name" autoComplete="name" value={form.name} onChange={(e) => set('name', e.target.value)} aria-invalid={!!errors.name} />
          </Field>
          <Field id="w-address" label="Dirección" error={errors.address} hint="Calle, casa o edificio, y un punto de referencia">
            <Input id="w-address" autoComplete="street-address" value={form.address} onChange={(e) => set('address', e.target.value)} aria-invalid={!!errors.address} />
          </Field>
          {c.zones.length > 0 && (
            <Field id="w-zone" label="Zona" error={errors.zone}>
              <Select id="w-zone" value={effectiveZone} onChange={(e) => set('zone', e.target.value)} aria-invalid={!!errors.zone}>
                {c.zones.length > 1 && <option value="">Elige…</option>}
                {c.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
              </Select>
            </Field>
          )}
          <div className={cn('grid gap-3', c.slots.length > 0 ? 'grid-cols-2' : 'grid-cols-1')}>
            <Field id="w-date" label="Día">
              <Select id="w-date" value={form.date || today} onChange={(e) => set('date', e.target.value)}>
                {dates.map((d, i) => <option key={d} value={d}>{i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : formatDate(d)}</option>)}
              </Select>
            </Field>
            {c.slots.length > 0 && (
              <Field id="w-slot" label="Turno" error={errors.slot}>
                <Select id="w-slot" value={effectiveSlot} onChange={(e) => set('slot', e.target.value)} aria-invalid={!!errors.slot}>
                  {c.slots.length > 1 && <option value="">Elige…</option>}
                  {c.slots.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </Field>
            )}
          </div>
          <Field id="w-pay" label="¿Cómo vas a pagar? (opcional)">
            <Select id="w-pay" value={form.payment} onChange={(e) => set('payment', e.target.value)}>
              <option value="">No sé todavía</option>
              {Object.entries(PAYMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field id="w-notes" label="Nota (opcional)">
            <Input id="w-notes" value={form.notes} onChange={(e) => set('notes', e.target.value)} maxLength={300} />
          </Field>
        </section>

        {c.phone && (
          <p className="text-center text-xs text-muted-foreground">
            ¿Dudas? Escríbenos al <span className="tabular-nums">{formatPhone(c.phone.replace(/^\+/, ''))}</span>
          </p>
        )}
        <p className="flex items-center justify-center gap-1.5 pt-2 text-xs text-muted-foreground">
          <span>Con tecnología</span>
          <Link to="/" className="text-foreground hover:opacity-90">
            <LlenappWordmark size="sm" />
          </Link>
        </p>
      </form>

      <div className="fixed inset-x-0 bottom-0 border-t bg-background/95 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),12px)]">
        <div className="mx-auto max-w-lg space-y-2">
          <ErrorText>{order.isError ? toSpanishError(order.error) : null}</ErrorText>
          <div className="flex items-center gap-3">
            <div className="flex-1">
              <p className="font-display text-xl font-extrabold tabular-nums">{formatUsd(totalUsd)}</p>
              {c.rate_ves ? <p className={cn('text-xs text-muted-foreground tabular-nums')}>{formatVes(round2(totalUsd * c.rate_ves))}</p> : null}
            </div>
            <Button type="submit" form="order-form" size="pos" className="h-12 rounded-xl px-6 font-bold" disabled={order.isPending}>
              {order.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Hacer pedido
            </Button>
          </div>
        </div>
      </div>
    </main>
  )
}
