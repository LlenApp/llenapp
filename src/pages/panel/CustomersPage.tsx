import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageCircle } from 'lucide-react'
import { z } from 'zod'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { whatsAppHref } from '@/components/DeliveryNote'
import { ErrorText, Field, Select } from '@/components/Field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate } from '@/lib/format'
import { fillTemplate, formatPhone, portalUrl, useTemplates } from '@/lib/orders'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { useZonesSlots } from './StaffOrderDialog'

type Customer = {
  id: string
  phone: string
  name: string
  address: string | null
  zone_id: string | null
  notes: string | null
  bottles_held: number
  reminder_days: number | null
  orders_count: number
  last_order_at: string | null
}

const dueSchema = z.array(z.object({ id: z.string(), name: z.string(), phone: z.string(), last_order_at: z.string(), days: z.coerce.number(), bottles_held: z.coerce.number() }))

export function CustomersPage() {
  const { membership } = useAuth()
  const tenantId = membership!.tenant_id
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<'due' | 'all'>('due')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Customer | null>(null)
  const templates = useTemplates(tenantId)
  const zs = useZonesSlots(tenantId)

  const due = useQuery({
    queryKey: ['reminders', tenantId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_due_reminders', { p_tenant_id: tenantId })
      if (error) throw error
      return dueSchema.parse(data)
    },
  })

  const customers = useQuery({
    queryKey: ['customers', tenantId],
    enabled: tab === 'all',
    queryFn: async () => {
      const { data, error } = await supabase
        .from('customers')
        .select('id, phone, name, address, zone_id, notes, bottles_held, reminder_days, orders_count, last_order_at')
        .eq('tenant_id', tenantId)
        .order('last_order_at', { ascending: false, nullsFirst: false })
        .limit(500)
      if (error) throw error
      return data as Customer[]
    },
  })

  const remind = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('mark_reminded', { p_customer_id: id })
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['reminders', tenantId] }),
  })

  function sendReminder(c: { id: string; name: string; phone: string }) {
    const body = templates.data?.repurchase_reminder ?? 'Hola {nombre}, ¿te toca recargar el agua? Pide aquí: {enlace}'
    const text = fillTemplate(body, {
      nombre: c.name.split(' ')[0],
      empresa: membership!.tenant_name,
      enlace: portalUrl(membership!.tenant_slug),
    })
    window.open(whatsAppHref(text, c.phone), '_blank', 'noopener')
    remind.mutate(c.id)
  }

  const q = search.trim().toLowerCase()
  const filtered = (customers.data ?? []).filter((c) => !q || c.name.toLowerCase().includes(q) || c.phone.includes(q.replace(/\D/g, '') || '~'))
  const zone = (id: string | null) => zs.data?.zones.find((z) => z.id === id)?.name ?? ''

  return (
    <>
      <PageHeader title="Clientes" description="Quién compra, cuántos botellones tiene en su casa y a quién recordarle." />

      <div className="mb-4 inline-flex rounded-md border bg-card p-0.5" role="tablist">
        {(['due', 'all'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={cn('h-8 rounded px-3 text-sm', tab === t ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground')}>
            {t === 'due' ? `Recordar hoy${due.data ? ` (${due.data.length})` : ''}` : 'Todos'}
          </button>
        ))}
      </div>

      <ErrorText>{remind.isError ? toSpanishError(remind.error) : due.isError ? toSpanishError(due.error) : null}</ErrorText>

      {tab === 'due' ? (
        <section className="rounded-lg border bg-card">
          <ul className="divide-y">
            {due.isPending && <li className="px-4 py-3"><Skeleton className="h-10" /></li>}
            {due.data?.map((c) => (
              <li key={c.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{c.name}</p>
                  <p className="text-xs text-muted-foreground">
                    <span className="font-mono">{formatPhone(c.phone)}</span> · último pedido {formatDate(c.last_order_at.slice(0, 10))}
                    {c.bottles_held > 0 ? ` · tiene ${c.bottles_held} botellón(es) nuestros` : ''}
                  </p>
                </div>
                <Button size="sm" onClick={() => sendReminder(c)} disabled={remind.isPending}>
                  <MessageCircle aria-hidden /> Recordar
                </Button>
              </li>
            ))}
            {due.data?.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Nadie para recordar hoy.</li>}
          </ul>
        </section>
      ) : (
        <>
          <Input className="mb-3 max-w-sm" placeholder="Buscar por nombre o teléfono" value={search} onChange={(e) => setSearch(e.target.value)} />
          <section className="rounded-lg border bg-card">
            <ul className="divide-y">
              {customers.isPending && <li className="px-4 py-3"><Skeleton className="h-10" /></li>}
              {filtered.map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => setEditing(c)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-secondary">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{c.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        <span className="font-mono">{formatPhone(c.phone)}</span>
                        {zone(c.zone_id) ? ` · ${zone(c.zone_id)}` : ''}
                        {c.last_order_at ? ` · último ${formatDate(c.last_order_at.slice(0, 10))}` : ' · sin entregas'}
                      </p>
                    </div>
                    {c.bottles_held > 0 && <Badge variant="warning">{c.bottles_held} bot.</Badge>}
                    <span className="font-mono text-xs text-muted-foreground">{c.orders_count} ped.</span>
                  </button>
                </li>
              ))}
              {customers.data && filtered.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Sin resultados.</li>}
            </ul>
          </section>
        </>
      )}

      {editing && (
        <EditCustomerDialog customer={editing} zones={zs.data?.zones ?? []} tenantId={tenantId} onClose={() => setEditing(null)} />
      )}
    </>
  )
}

function EditCustomerDialog({
  customer,
  zones,
  tenantId,
  onClose,
}: {
  customer: Customer
  zones: { id: string; name: string }[]
  tenantId: string
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [f, setF] = useState({
    name: customer.name,
    address: customer.address ?? '',
    zone: customer.zone_id ?? '',
    notes: customer.notes ?? '',
    days: customer.reminder_days ? String(customer.reminder_days) : '',
  })
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('customers')
        .update({
          name: f.name.trim(),
          address: f.address.trim() || null,
          zone_id: f.zone || null,
          notes: f.notes.trim() || null,
          reminder_days: f.days ? Number(f.days) : null,
        })
        .eq('id', customer.id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers', tenantId] })
      onClose()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (f.name.trim().length < 2) return setError('Escribe el nombre.')
    if (f.days && !(Number(f.days) >= 1 && Number(f.days) <= 90)) return setError('Los días para recordar van de 1 a 90.')
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{customer.name}</DialogTitle>
          <DialogDescription>
            <span className="font-mono">{formatPhone(customer.phone)}</span> · {customer.orders_count} pedidos entregados · tiene {customer.bottles_held} botellón(es) nuestros
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <Field id="cu-name" label="Nombre"><Input id="cu-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field id="cu-address" label="Dirección"><Input id="cu-address" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="cu-zone" label="Zona">
              <Select id="cu-zone" value={f.zone} onChange={(e) => setF({ ...f, zone: e.target.value })}>
                <option value="">—</option>
                {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
              </Select>
            </Field>
            <Field id="cu-days" label="Recordar cada (días)" hint="Vacío = lo de la empresa">
              <Input id="cu-days" inputMode="numeric" className="font-mono" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value.replace(/\D/g, '') })} />
            </Field>
          </div>
          <Field id="cu-notes" label="Nota"><Input id="cu-notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={300} /></Field>
          <ErrorText>{error ?? (save.isError ? toSpanishError(save.error) : null)}</ErrorText>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={save.isPending}>Guardar</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
