import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Minus, Plus } from 'lucide-react'
import { z } from 'zod'
import { useAuth } from '@/auth/context'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ErrorText, Field, Select } from '@/components/Field'
import { formatUsd, PAYMENT_LABELS, round2, todayInCaracas } from '@/lib/format'
import { useProducts } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { personNameSchema, sanitizePersonName, sanitizeVePhone, vePhoneSchema } from '@/lib/validation'

export function useZonesSlots(tenantId: string) {
  return useQuery({
    queryKey: ['zones-slots', tenantId],
    queryFn: async () => {
      const [zones, slots] = await Promise.all([
        supabase.from('delivery_zones').select('id, name, is_active, sort_order').eq('tenant_id', tenantId).order('sort_order').order('name'),
        supabase.from('delivery_slots').select('id, name, is_active, sort_order').eq('tenant_id', tenantId).order('sort_order').order('name'),
      ])
      if (zones.error) throw zones.error
      if (slots.error) throw slots.error
      return { zones: zones.data, slots: slots.data }
    },
  })
}

const schema = z.object({
  phone: vePhoneSchema,
  name: personNameSchema,
  address: z.string().trim().min(5, 'Escribe la dirección'),
  slot: z.string(),
})

/** Order taken by phone or in person (any active product, no hourly limit). */
export function StaffOrderDialog({ tenantId, onClose }: { tenantId: string; onClose: () => void }) {
  const { hasModule } = useAuth()
  const queryClient = useQueryClient()
  const products = useProducts(tenantId, false)
  const zs = useZonesSlots(tenantId)
  const [qty, setQty] = useState<Record<string, number>>({})
  const [f, setF] = useState({ phone: '', name: '', address: '', zone: '', slot: '', date: todayInCaracas(), payment: '', notes: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const set = (k: keyof typeof f, v: string) => setF((s) => ({ ...s, [k]: v }))

  const lookup = useMutation({
    mutationFn: async (phone: string) => {
      const { data, error } = await supabase.from('customers')
        .select('name, address, zone_id').eq('tenant_id', tenantId)
        .eq('phone', `58${phone.slice(1)}`).maybeSingle()
      if (error) throw error
      return data
    },
    onSuccess: (customer, phone) => {
      if (!customer) return
      setF((current) => current.phone === phone ? {
        ...current,
        name: customer.name,
        address: customer.address ?? '',
        zone: zs.data?.zones.some((zone) => zone.is_active && zone.id === customer.zone_id) ? customer.zone_id! : '',
      } : current)
      setErrors({})
    },
  })

  const active = (products.data ?? []).filter((p) => p.is_active)
  const activeSlots = (zs.data?.slots ?? []).filter((s) => s.is_active)
  const effectiveSlot = activeSlots.length === 1 ? activeSlots[0].id : f.slot
  const total = round2(active.reduce((s, p) => s + p.price_usd * (qty[p.id] ?? 0), 0))

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('create_staff_order', {
        p_tenant_id: tenantId,
        p_phone: f.phone,
        p_name: f.name,
        p_address: f.address,
        p_zone_id: f.zone || null,
        p_slot_id: effectiveSlot || null,
        p_delivery_date: f.date,
        p_items: Object.entries(qty).filter(([, q]) => q > 0).map(([product_id, q]) => ({ product_id, qty: q })),
        p_payment_hint: f.payment || undefined,
        p_notes: f.notes || undefined,
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders', tenantId] })
      queryClient.invalidateQueries({ queryKey: ['orders-list', tenantId] })
      onClose()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const parsed = schema.safeParse({ ...f, slot: effectiveSlot })
    const next: Record<string, string> = {}
    if (!parsed.success) for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message
    if (activeSlots.length > 0 && !effectiveSlot) next.slot = 'Elige el turno'
    if (total <= 0) next.items = 'Agrega al menos un producto'
    setErrors(next)
    if (Object.keys(next).length === 0) save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nuevo pedido</DialogTitle>
          <DialogDescription>Para pedidos que llegan por teléfono o WhatsApp.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="so-phone" label="Celular" error={errors.phone}>
              <Input
                id="so-phone"
                type="tel"
                inputMode="numeric"
                className="font-mono tabular-nums"
                placeholder="04121234567"
                value={f.phone}
                onChange={(e) => { lookup.reset(); set('phone', sanitizeVePhone(e.target.value)) }}
                aria-invalid={!!errors.phone}
              />
              {hasModule('customers') && <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={lookup.isPending || !vePhoneSchema.safeParse(f.phone).success}
                onClick={() => lookup.mutate(f.phone)}
              >
                Buscar cliente
              </Button>}
              {lookup.isSuccess && lookup.data === null && <p className="text-xs text-muted-foreground">Ingresa los datos del cliente nuevo.</p>}
              {lookup.isError && <ErrorText>{toSpanishError(lookup.error)}</ErrorText>}
            </Field>
            <Field id="so-name" label="Nombre" error={errors.name}>
              <Input
                id="so-name"
                maxLength={80}
                placeholder="Ej: María Pérez"
                value={f.name}
                onChange={(e) => set('name', sanitizePersonName(e.target.value))}
                aria-invalid={!!errors.name}
              />
            </Field>
          </div>
          <Field id="so-address" label="Dirección" error={errors.address}>
            <Input id="so-address" value={f.address} onChange={(e) => set('address', e.target.value)} />
          </Field>
          <div className={activeSlots.length > 0 ? 'grid grid-cols-3 gap-3' : 'grid grid-cols-2 gap-3'}>
            <Field id="so-zone" label="Zona">
              <Select id="so-zone" value={f.zone} onChange={(e) => set('zone', e.target.value)}>
                <option value="">—</option>
                {zs.data?.zones.filter((z) => z.is_active).map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
              </Select>
            </Field>
            <Field id="so-date" label="Día">
              <Input id="so-date" type="date" className="tabular-nums" value={f.date} min={todayInCaracas()} onChange={(e) => set('date', e.target.value)} />
            </Field>
            {activeSlots.length > 0 && (
              <Field id="so-slot" label="Turno" error={errors.slot}>
                <Select id="so-slot" value={effectiveSlot} onChange={(e) => set('slot', e.target.value)}>
                  {activeSlots.length > 1 && <option value="">—</option>}
                  {activeSlots.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </Select>
              </Field>
            )}
          </div>
          <fieldset className="rounded-md border">
            <legend className="ml-3 px-1 text-sm font-medium">Productos</legend>
            <ul className="divide-y">
              {active.map((p) => {
                const q = qty[p.id] ?? 0
                return (
                  <li key={p.id} className="flex items-center gap-2 px-3 py-2">
                    <span className="min-w-0 flex-1 truncate text-sm">{p.name}</span>
                    <span className="text-xs text-muted-foreground">{formatUsd(p.price_usd)}</span>
                    <Button type="button" variant="outline" size="icon-sm" aria-label={`Quitar ${p.name}`} disabled={q === 0} onClick={() => setQty((s) => ({ ...s, [p.id]: q - 1 }))}>
                      <Minus />
                    </Button>
                    <span className="w-6 text-center text-sm">{q}</span>
                    <Button type="button" variant="outline" size="icon-sm" aria-label={`Agregar ${p.name}`} disabled={q >= 50} onClick={() => setQty((s) => ({ ...s, [p.id]: q + 1 }))}>
                      <Plus />
                    </Button>
                  </li>
                )
              })}
            </ul>
            {errors.items && <p className="px-3 pb-2 text-xs text-destructive">{errors.items}</p>}
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="so-pay" label="Pagará con">
              <Select id="so-pay" value={f.payment} onChange={(e) => set('payment', e.target.value)}>
                <option value="">No sabe</option>
                {Object.entries(PAYMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field id="so-notes" label="Nota">
              <Input id="so-notes" value={f.notes} onChange={(e) => set('notes', e.target.value)} maxLength={300} />
            </Field>
          </div>
          <ErrorText>{save.isError ? toSpanishError(save.error) : null}</ErrorText>
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">{formatUsd(total)}</span>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
                Crear pedido
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
