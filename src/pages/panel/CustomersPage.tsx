import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { z } from 'zod'
import { ArrowLeft, Download, MessageCircle, Pencil, Phone, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { whatsAppHref } from '@/components/DeliveryNote'
import { PaymentBadge, StatusBadge } from '@/components/OrderBadges'
import { ErrorText, Field, Select } from '@/components/Field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { downloadCsv } from '@/lib/csv'
import { formatDate, formatDateTime, formatUsd } from '@/lib/format'
import { fillTemplate, formatPhone, portalUrl, useTemplates } from '@/lib/orders'
import { useDueReminders } from '@/lib/queries'
import { smartDeleteCustomer } from '@/lib/smart-delete'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { personNameSchema, sanitizePersonName, sanitizeVePhone, vePhoneSchema } from '@/lib/validation'
import { cn } from '@/lib/utils'
import { normalizeCustomerDocument } from '@/lib/plantOperations'
import { useZonesSlots } from './StaffOrderDialog'
import { CustomerPortalLinks } from './CustomerPortalLinks'

const num = z.coerce.number()
const customerSchema = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string(),
  identity_document: z.string().nullable().optional(),
  address: z.string().nullable(),
  zone_id: z.string().nullable(),
  notes: z.string().nullable(),
  bottles_held: num,
  reminder_days: num.nullable(),
  reminded_at: z.string().nullable(),
  created_at: z.string(),
  is_active: z.boolean().optional().default(true),
  orders_count: num,
  open_orders: num,
  total_usd: num,
  last_activity: z.string().nullable(),
})
type Customer = z.infer<typeof customerSchema>

const DAY = 86_400_000
/** Whole days since an ISO date (null = never). */
function daysSince(iso: string | null, now = Date.now()) {
  return iso ? Math.max(0, Math.floor((now - new Date(iso).getTime()) / DAY)) : null
}
const agoText = (days: number | null) =>
  days === null ? 'nunca' : days === 0 ? 'hoy' : days === 1 ? 'ayer' : `hace ${days} días`

function useCustomersDb(tenantId: string) {
  return useQuery({
    queryKey: ['customers-db', tenantId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_customers', { p_tenant_id: tenantId })
      if (error) throw error
      return z.array(customerSchema).parse(data)
    },
  })
}

/** Opens WhatsApp with the repurchase template and records that we reminded. */
function useReminder(tenantId: string) {
  const { membership } = useAuth()
  const queryClient = useQueryClient()
  const templates = useTemplates(tenantId)
  const mark = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('mark_reminded', { p_customer_id: id })
      if (error) throw error
    },
    onSuccess: (_, id) => {
      for (const key of ['reminders', 'customers-db']) queryClient.invalidateQueries({ queryKey: [key, tenantId] })
      queryClient.invalidateQueries({ queryKey: ['customer-detail', id] })
    },
  })
  function send(c: { id: string; name: string; phone: string }) {
    const body = templates.data?.repurchase_reminder ?? 'Hola {nombre}, ¿te toca recargar el agua? Pide aquí: {enlace}'
    const text = fillTemplate(body, {
      nombre: c.name.split(' ')[0],
      empresa: membership!.tenant_name,
      enlace: portalUrl(membership!.tenant_slug),
    })
    window.open(whatsAppHref(text, c.phone), '_blank', 'noopener')
    mark.mutate(c.id)
  }
  return { send, error: mark.error, pending: mark.isPending }
}

function ContactButtons({ c, onRemind, busy }: { c: { phone: string }; onRemind: () => void; busy?: boolean }) {
  return (
    <div className="flex shrink-0 gap-1">
      <Button asChild size="icon-sm" variant="outline"><a href={`tel:+${c.phone}`} aria-label="Llamar" title="Llamar"><Phone /></a></Button>
      <Button size="sm" onClick={onRemind} disabled={busy}><MessageCircle aria-hidden /> Recordar</Button>
    </div>
  )
}

type Tab = 'base' | 'sin' | 'hoy'
const TABS: { key: Tab; label: string }[] = [
  { key: 'base', label: 'Base de datos' },
  { key: 'sin', label: 'Sin comprar' },
  { key: 'hoy', label: 'Recordar hoy' },
]

export function CustomersPage() {
  const { membership } = useAuth()
  const tenantId = membership!.tenant_id
  const [params, setParams] = useSearchParams()
  const tab = (TABS.some((t) => t.key === params.get('ver')) ? params.get('ver') : 'base') as Tab
  const setTab = (t: Tab) => setParams(t === 'base' ? {} : { ver: t }, { replace: true })
  const [adding, setAdding] = useState(false)
  const due = useDueReminders(tenantId)

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Clientes" description="Tu base de clientes: cuánto compran, cuándo fue la última vez y a quién recordarle." />
        <Button onClick={() => setAdding(true)}><Plus aria-hidden /> Cliente</Button>
      </div>

      <div className="mb-5 flex max-w-full gap-1 overflow-x-auto [scrollbar-width:none] rounded-full border border-border bg-card p-1 sm:inline-flex" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
            className={cn('h-9 shrink-0 rounded-full px-4 text-[13px] transition-colors', tab === t.key ? 'bg-primary font-semibold text-primary-foreground shadow-sm' : 'font-medium text-muted-foreground hover:text-foreground')}>
            {t.label}{t.key === 'hoy' && due.data ? <span className="ml-1 text-xs opacity-80">{due.data.length}</span> : null}
          </button>
        ))}
      </div>

      {tab === 'base' && <CustomerBase tenantId={tenantId} />}
      {tab === 'sin' && <NotBuying tenantId={tenantId} />}
      {tab === 'hoy' && <DueToday tenantId={tenantId} />}

      {adding && <AddCustomerDialog tenantId={tenantId} onClose={() => setAdding(false)} />}
    </>
  )
}

// ---------------------------------------------------------------------
// Base de datos
// ---------------------------------------------------------------------
type Sort = 'recent' | 'spent' | 'name'

function CustomerBase({ tenantId }: { tenantId: string }) {
  const customers = useCustomersDb(tenantId)
  const zs = useZonesSlots(tenantId)
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [zone, setZone] = useState('')
  const [onlyBottles, setOnlyBottles] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [sort, setSort] = useState<Sort>('recent')
  const quickRemove = useMutation({
    mutationFn: (c: Customer) => smartDeleteCustomer(c),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers-db', tenantId] })
      queryClient.invalidateQueries({ queryKey: ['reminders', tenantId] })
    },
  })
  const zoneName = (id: string | null) => zs.data?.zones.find((z) => z.id === id)?.name ?? ''

  const rawAll = customers.data ?? []
  const archivedCount = rawAll.filter((c) => !c.is_active).length
  const all = rawAll.filter((c) => c.is_active)

  const q = search.trim().toLowerCase()
  const digits = q.replace(/\D/g, '')
  const list = (showArchived ? rawAll : all)
    .filter((c) => !q || c.name.toLowerCase().includes(q) || (digits.length >= 3 && formatPhone(c.phone).replace(/\D/g, '').includes(digits))
      || (c.address ?? '').toLowerCase().includes(q))
    .filter((c) => !zone || c.zone_id === zone)
    .filter((c) => !onlyBottles || c.bottles_held > 0)
    .sort((a, b) =>
      sort === 'spent' ? b.total_usd - a.total_usd
        : sort === 'name' ? a.name.localeCompare(b.name, 'es')
          : (b.last_activity ?? '').localeCompare(a.last_activity ?? ''))

  const totalBottles = all.reduce((s, c) => s + c.bottles_held, 0)

  function exportCsv() {
    downloadCsv(
      `clientes-${new Date().toISOString().slice(0, 10)}`,
      ['Nombre', 'Teléfono', 'Dirección', 'Zona', 'Pedidos', 'Total comprado (USD)', 'Botellones nuestros', 'Última compra', 'Nota'],
      list.map((c) => [
        c.name,
        formatPhone(c.phone),
        c.address,
        zoneName(c.zone_id),
        c.orders_count,
        c.total_usd,
        c.bottles_held,
        c.last_activity ? c.last_activity.slice(0, 10) : '',
        c.notes,
      ]),
    )
  }

  return (
    <>
      <div className="mb-3 grid grid-cols-3 gap-2 sm:max-w-lg">
        <Stat label="Clientes" value={String(all.length)} />
        <Stat label="Compraron este mes" value={String(all.filter((c) => (daysSince(c.last_activity) ?? 999) <= 30).length)} />
        <Stat label="Botellones afuera" value={String(totalBottles)} />
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        <Input className="h-9 w-full sm:w-64" placeholder="Buscar nombre, teléfono o dirección" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select aria-label="Zona" className="w-auto" value={zone} onChange={(e) => setZone(e.target.value)}>
          <option value="">Todas las zonas</option>
          {zs.data?.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        </Select>
        <Select aria-label="Ordenar" className="w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="recent">Compra más reciente</option>
          <option value="spent">Los que más compran</option>
          <option value="name">Nombre (A–Z)</option>
        </Select>
        <label className="flex h-9 items-center gap-2 rounded-md border bg-card px-3 text-sm">
          <input type="checkbox" checked={onlyBottles} onChange={(e) => setOnlyBottles(e.target.checked)} className="accent-primary" />
          Con botellones nuestros
        </label>
        <Button variant="outline" className="ml-auto" disabled={!list.length} onClick={exportCsv}><Download aria-hidden /> Exportar</Button>
      </div>

      <ErrorText>{customers.isError ? toSpanishError(customers.error) : null}</ErrorText>

      <section className="rounded-2xl border border-border/80 bg-card overflow-hidden">
        <div className="hidden grid-cols-[1fr_90px_110px_120px] gap-3 border-b border-border/60 px-5 py-2.5 text-xs font-medium text-muted-foreground md:grid">
          <span>Cliente</span><span className="text-right">Pedidos</span><span className="text-right">Total</span><span className="text-right">Última compra</span>
        </div>
        <ul className="divide-y divide-border/50">
          {customers.isPending && <li className="space-y-2 p-5"><Skeleton className="h-10" /><Skeleton className="h-10" /></li>}
          {list.map((c) => (
            <li key={c.id} className="flex items-center">
              <Link to={`/panel/clientes/${c.id}`} className="grid min-w-0 flex-1 grid-cols-[1fr_auto] items-center gap-3 px-5 py-3.5 transition-colors hover:bg-accent/40 md:grid-cols-[1fr_90px_110px_120px]">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 truncate text-sm font-medium">
                    <span className={cn(!c.is_active && 'text-muted-foreground line-through')}>{c.name}</span>
                    {!c.is_active && <Badge variant="secondary">Archivado</Badge>}
                    {c.bottles_held > 0 && <Badge variant="warning">{c.bottles_held} bot.</Badge>}
                    {c.open_orders > 0 && <Badge variant="secondary">pedido en curso</Badge>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    <span className="tabular-nums">{formatPhone(c.phone)}</span>
                    {zoneName(c.zone_id) ? ` · ${zoneName(c.zone_id)}` : ''}
                    <span className="md:hidden"> · {c.orders_count} ped. · {agoText(daysSince(c.last_activity))}</span>
                  </p>
                </div>
                <span className="hidden text-right text-sm md:block">{c.orders_count}</span>
                <span className="text-right text-sm">{formatUsd(c.total_usd)}</span>
                <span className="hidden text-right text-xs text-muted-foreground md:block">{agoText(daysSince(c.last_activity))}</span>
              </Link>
              <div className="pr-3">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="text-muted-foreground hover:text-destructive"
                  disabled={quickRemove.isPending}
                  aria-label={`Eliminar ${c.name}`}
                  title={c.is_active ? 'Eliminar o archivar cliente' : 'Eliminar cliente'}
                  onClick={() => {
                    if (
                      window.confirm(
                        `¿Eliminar a "${c.name}"? Si ya tiene compras o pedidos, se archivará automáticamente para conservar tu historial.`,
                      )
                    ) {
                      quickRemove.mutate(c)
                    }
                  }}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </Button>
              </div>
            </li>
          ))}
          {customers.data && list.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-muted-foreground">
              {all.length === 0 ? 'Aún no hay clientes. Se agregan solos con cada pedido, o agrégalos con el botón "Cliente".' : 'Sin resultados.'}
            </li>
          )}
        </ul>
      </section>
      {archivedCount > 0 && (
        <div className="mt-3">
          <Button variant="ghost" size="sm" onClick={() => setShowArchived((s) => !s)}>
            {showArchived ? 'Ocultar archivados' : `Ver archivados (${archivedCount})`}
          </Button>
        </div>
      )}
    </>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border/80 bg-card px-4 py-3">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold font-display tabular-nums">{value}</p>
    </div>
  )
}

// ---------------------------------------------------------------------
// Sin comprar
// ---------------------------------------------------------------------
const RANGES = [7, 15, 30, 60]

function NotBuying({ tenantId }: { tenantId: string }) {
  const customers = useCustomersDb(tenantId)
  const reminder = useReminder(tenantId)
  const [days, setDays] = useState(15)
  const [hideReminded, setHideReminded] = useState(true)

  const list = (customers.data ?? [])
    .filter((c) => c.is_active)
    .map((c) => ({ ...c, idle: daysSince(c.last_activity), remindedDays: daysSince(c.reminded_at) }))
    .filter((c) => c.open_orders === 0 && (c.idle === null || c.idle >= days))
    .filter((c) => !hideReminded || c.remindedDays === null || c.remindedDays >= 3)
    .sort((a, b) => (a.idle === null ? -1 : 0) - (b.idle === null ? -1 : 0) || (a.idle ?? 0) - (b.idle ?? 0))

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">No compran hace más de</span>
        <div className="inline-flex rounded-md bg-input/60 p-1">
          {RANGES.map((d) => (
            <button key={d} onClick={() => setDays(d)} aria-pressed={days === d}
              className={cn('h-9 rounded-sm px-3.5 text-[13px] tabular-nums', days === d ? 'bg-card font-bold text-foreground shadow-e1' : 'font-semibold text-muted-foreground hover:text-foreground')}>
              {d}
            </button>
          ))}
        </div>
        <span className="text-sm text-muted-foreground">días</span>
        <label className="flex items-center gap-2 text-sm sm:ml-auto">
          <input type="checkbox" checked={hideReminded} onChange={(e) => setHideReminded(e.target.checked)} className="accent-primary" />
          Ocultar los recordados hace poco
        </label>
      </div>

      <ErrorText>{customers.isError ? toSpanishError(customers.error) : reminder.error ? toSpanishError(reminder.error) : null}</ErrorText>

      <section className="rounded-lg border bg-card">
        <ul className="divide-y">
          {customers.isPending && <li className="p-4"><Skeleton className="h-10" /></li>}
          {list.map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-4 py-3">
              <Link to={`/panel/clientes/${c.id}`} className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{c.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  <span className="tabular-nums">{formatPhone(c.phone)}</span>
                  {' · '}{c.idle === null ? 'nunca ha comprado' : `última compra ${agoText(c.idle)}`}
                  {c.remindedDays !== null ? ` · recordado ${agoText(c.remindedDays)}` : ''}
                </p>
              </Link>
              <ContactButtons c={c} busy={reminder.pending} onRemind={() => reminder.send(c)} />
            </li>
          ))}
          {customers.data && list.length === 0 && (
            <li className="px-4 py-8 text-center text-sm text-muted-foreground">Todos tus clientes compraron en los últimos {days} días.</li>
          )}
        </ul>
      </section>
      <p className="mt-2 text-xs text-muted-foreground">
        "Recordar" abre WhatsApp con el mensaje de recompra (lo editas en Empresa → Mensajes de WhatsApp) y anota que ya le escribiste.
      </p>
    </>
  )
}

// ---------------------------------------------------------------------
// Recordar hoy (each customer's own cycle)
// ---------------------------------------------------------------------
function DueToday({ tenantId }: { tenantId: string }) {
  const due = useDueReminders(tenantId)
  const reminder = useReminder(tenantId)
  return (
    <>
      <ErrorText>{due.isError ? toSpanishError(due.error) : reminder.error ? toSpanishError(reminder.error) : null}</ErrorText>
      <section className="rounded-lg border bg-card">
        <ul className="divide-y">
          {due.isPending && <li className="p-4"><Skeleton className="h-10" /></li>}
          {due.data?.map((c) => (
            <li key={c.id} className="flex items-center gap-3 px-4 py-3">
              <Link to={`/panel/clientes/${c.id}`} className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{c.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  <span className="tabular-nums">{formatPhone(c.phone)}</span> · último pedido {formatDate(c.last_order_at.slice(0, 10))} · recarga cada {c.days} días
                  {c.bottles_held > 0 ? ` · tiene ${c.bottles_held} botellón(es) nuestros` : ''}
                </p>
              </Link>
              <ContactButtons c={c} busy={reminder.pending} onRemind={() => reminder.send(c)} />
            </li>
          ))}
          {due.data?.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted-foreground">Nadie para recordar hoy.</li>}
        </ul>
      </section>
      <p className="mt-2 text-xs text-muted-foreground">
        Aquí salen los clientes a los que ya les toca según cada cuántos días suelen recargar (lo cambias en la ficha del cliente).
      </p>
    </>
  )
}

// ---------------------------------------------------------------------
// Customer detail
// ---------------------------------------------------------------------
const detailSchema = z.object({
  customer: z.object({
    id: z.string(),
    name: z.string(),
    phone: z.string(),
    identity_document: z.string().nullable().optional(),
    address: z.string().nullable(),
    zone_id: z.string().nullable(),
    notes: z.string().nullable(),
    bottles_held: num,
    reminder_days: num.nullable(),
    reminded_at: z.string().nullable(),
    created_at: z.string(),
    is_active: z.boolean().optional().default(true),
  }),
  orders: z.array(z.object({
    id: z.string(), number: num, status: z.string(), total_usd: num, delivery_date: z.string(), created_at: z.string(),
    payment_status: z.enum(['unpaid', 'reported', 'paid']),
  })),
  sales: z.array(z.object({ id: z.string(), number: num, status: z.string(), total_usd: num, created_at: z.string() })),
})

function CustomerDocument({ customer }: { customer: Pick<Customer, 'id' | 'identity_document'> }) {
  const queryClient = useQueryClient()
  const [document, setDocument] = useState(customer.identity_document ?? '')
  const normalized = normalizeCustomerDocument(document)
  const invalid = document.trim() !== '' && !normalized
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('save_customer_document', { p_customer_id: customer.id, p_document: normalized })
      if (error) throw error
      return normalized
    },
    onSuccess: (value) => {
      setDocument(value)
      queryClient.invalidateQueries({ queryKey: ['customer-detail', customer.id] })
    },
  })
  return (
    <form className="my-4 flex max-w-xs flex-wrap items-end gap-2" onSubmit={(event) => {
      event.preventDefault()
      if (!invalid && !save.isPending) save.mutate()
    }}>
      <Field id="customer-document" label="Cédula" error={invalid ? 'Escribe una cédula válida.' : undefined}>
        <Input id="customer-document" value={document} placeholder="V-12345678" autoComplete="off"
          onChange={(event) => { save.reset(); setDocument(event.target.value) }} />
      </Field>
      <Button variant="outline" type="submit" disabled={invalid || save.isPending || normalized === (customer.identity_document ?? '')}>
        Guardar cédula
      </Button>
      {save.isError && <ErrorText>{toSpanishError(save.error)}</ErrorText>}
      {save.isSuccess && <p role="status" className="text-sm text-muted-foreground">Cédula actualizada.</p>}
    </form>
  )
}

export function CustomerDetailPage() {
  const { customerId = '' } = useParams()
  const { membership, hasModule } = useAuth()
  const tenantId = membership!.tenant_id
  const zs = useZonesSlots(tenantId)
  const reminder = useReminder(tenantId)
  const [editing, setEditing] = useState(false)

  const detail = useQuery({
    queryKey: ['customer-detail', customerId],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_customer_detail', { p_customer_id: customerId })
      if (error) throw error
      return detailSchema.parse(data)
    },
  })

  if (detail.isPending) return <Skeleton className="h-96" />
  if (detail.isError) {
    return (
      <div className="py-10 text-center">
        <ErrorText>{toSpanishError(detail.error)}</ErrorText>
        <Button asChild variant="link"><Link to="/panel/clientes">Volver a clientes</Link></Button>
      </div>
    )
  }

  const { customer: c, orders, sales } = detail.data
  const completed = sales.filter((s) => s.status === 'completed')
  const spent = completed.reduce((s, x) => s + x.total_usd, 0)
  const lastBuy = [completed[0]?.created_at, orders.find((o) => o.status !== 'cancelled')?.created_at].filter(Boolean).sort().pop() ?? null
  const zoneName = zs.data?.zones.find((z) => z.id === c.zone_id)?.name

  return (
    <>
      <Link to="/panel/clientes" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Clientes
      </Link>

      <CustomerDocument key={c.id} customer={c} />
      <CustomerPortalLinks customerId={c.id} tenantId={tenantId} />

      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl leading-8 font-extrabold tracking-tight md:text-[28px] md:leading-9">{c.name}</h1>
          <p className="text-sm">{formatPhone(c.phone)}</p>
          <p className="text-sm text-muted-foreground">{[c.address, zoneName].filter(Boolean).join(' · ') || 'Sin dirección'}</p>
          {c.notes && <p className="mt-1 text-sm">Nota: {c.notes}</p>}
        </div>
        <div className="flex gap-1">
          <Button variant="outline" size="icon" aria-label="Editar" title="Editar" onClick={() => setEditing(true)}><Pencil /></Button>
          <ContactButtons c={c} busy={reminder.pending} onRemind={() => reminder.send(c)} />
        </div>
      </div>
      <ErrorText>{reminder.error ? toSpanishError(reminder.error) : null}</ErrorText>

      <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        <Stat label="Total comprado" value={formatUsd(spent)} />
        <Stat label="Compras" value={String(completed.length)} />
        <Stat label="Última compra" value={agoText(daysSince(lastBuy))} />
        <Stat label="Botellones nuestros" value={String(c.bottles_held)} />
      </div>
      <p className="mb-4 text-xs text-muted-foreground">
        Cliente desde {formatDate(c.created_at.slice(0, 10))}
        {c.reminder_days ? ` · recordar cada ${c.reminder_days} días` : ''}
        {c.reminded_at ? ` · último recordatorio ${agoText(daysSince(c.reminded_at))}` : ''}
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        {hasModule('delivery') && (
          <section className="rounded-lg border bg-card">
            <h2 className="border-b px-4 py-3 text-base font-bold">Pedidos</h2>
            <ul className="divide-y">
              {orders.map((o) => (
                <li key={o.id}>
                  <Link to={`/panel/pedidos/${o.id}`} className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-secondary">
                    <span className="text-xs text-muted-foreground">#{String(o.number).padStart(4, '0')}</span>
                    <span className="flex-1 text-xs text-muted-foreground">{formatDate(o.delivery_date)}</span>
                    <StatusBadge status={o.status} />
                    {o.status !== 'cancelled' && o.status !== 'delivered' && <PaymentBadge status={o.payment_status} />}
                    <span className="w-16 text-right">{formatUsd(o.total_usd)}</span>
                  </Link>
                </li>
              ))}
              {orders.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Sin pedidos.</li>}
            </ul>
          </section>
        )}
        <section className="rounded-lg border bg-card">
          <h2 className="border-b px-4 py-3 text-base font-bold">Compras (planta y delivery)</h2>
          <ul className="divide-y">
            {sales.map((s) => (
              <li key={s.id}>
                <Link to={`/panel/ventas/${s.id}`} className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-secondary">
                  <span className="text-xs text-muted-foreground">N° {String(s.number).padStart(6, '0')}</span>
                  <span className="flex-1 text-xs text-muted-foreground">{formatDateTime(s.created_at)}</span>
                  {s.status !== 'completed' && <Badge variant="outline">Anulada</Badge>}
                  <span className={cn('w-16 text-right', s.status !== 'completed' && 'text-muted-foreground line-through')}>{formatUsd(s.total_usd)}</span>
                </Link>
              </li>
            ))}
            {sales.length === 0 && (
              <li className="px-4 py-6 text-center text-sm text-muted-foreground">
                Sin compras. En el punto de venta, escribe su teléfono al cobrar para que salgan aquí.
              </li>
            )}
          </ul>
        </section>
      </div>

      {editing && <EditCustomerDialog customer={c} zones={zs.data?.zones ?? []} tenantId={tenantId} onClose={() => setEditing(false)} />}
    </>
  )
}

// ---------------------------------------------------------------------
// Dialogs
// ---------------------------------------------------------------------
function AddCustomerDialog({ tenantId, onClose }: { tenantId: string; onClose: () => void }) {
  const queryClient = useQueryClient()
  const zs = useZonesSlots(tenantId)
  const [f, setF] = useState({ name: '', phone: '', document: '', address: '', zone: '', notes: '' })
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: async (document: string | null) => {
      const { data, error } = await supabase.rpc('create_customer_with_document', {
        p_tenant_id: tenantId,
        p_phone: f.phone,
        p_document: document,
        p_name: f.name.trim(),
        p_address: f.address.trim() || undefined,
        p_zone_id: f.zone || undefined,
        p_notes: f.notes.trim() || undefined,
      })
      if (error) throw error
      return data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers-db', tenantId] })
      onClose()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const nameCheck = personNameSchema.safeParse(f.name)
    if (!nameCheck.success) return setError(nameCheck.error.issues[0]?.message ?? 'Nombre inválido.')
    const phoneCheck = vePhoneSchema.safeParse(f.phone)
    if (!phoneCheck.success) return setError(phoneCheck.error.issues[0]?.message ?? 'Celular inválido.')
    const document = normalizeCustomerDocument(f.document)
    if (f.document.trim() && !document) return setError('Escribe una cédula válida, por ejemplo V-12345678.')
    setError(null)
    save.mutate(document)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nuevo cliente</DialogTitle>
          <DialogDescription>Los clientes de la web y del teléfono se agregan solos. Usa esto para cargar los que ya tenías.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="nc-name" label="Nombre"><Input id="nc-name" value={f.name} onChange={(e) => setF({ ...f, name: sanitizePersonName(e.target.value) })} maxLength={80} autoFocus /></Field>
            <Field id="nc-phone" label="Celular"><Input id="nc-phone" type="tel" inputMode="numeric" className="font-mono tabular-nums" placeholder="04121234567" value={f.phone} onChange={(e) => setF({ ...f, phone: sanitizeVePhone(e.target.value) })} /></Field>
          </div>
          <Field id="nc-document" label="Cédula (opcional)">
            <Input id="nc-document" value={f.document} placeholder="V-12345678" autoComplete="off"
              onChange={(e) => setF({ ...f, document: e.target.value })} />
          </Field>
          <Field id="nc-address" label="Dirección"><Input id="nc-address" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} maxLength={200} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="nc-zone" label="Zona">
              <Select id="nc-zone" value={f.zone} onChange={(e) => setF({ ...f, zone: e.target.value })}>
                <option value="">—</option>
                {zs.data?.zones.filter((z) => z.is_active).map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
              </Select>
            </Field>
            <Field id="nc-notes" label="Nota"><Input id="nc-notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={300} /></Field>
          </div>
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

function EditCustomerDialog({
  customer,
  zones,
  tenantId,
  onClose,
}: {
  customer: Pick<Customer, 'id' | 'name' | 'phone' | 'address' | 'zone_id' | 'notes' | 'reminder_days' | 'bottles_held' | 'is_active'>
  zones: { id: string; name: string }[]
  tenantId: string
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [f, setF] = useState({
    name: sanitizePersonName(customer.name),
    phone: sanitizeVePhone(customer.phone),
    address: customer.address ?? '',
    zone: customer.zone_id ?? '',
    notes: customer.notes ?? '',
    days: customer.reminder_days ? String(customer.reminder_days) : '',
    bottles: String(customer.bottles_held ?? 0),
    is_active: customer.is_active,
  })
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('update_customer', {
        p_customer_id: customer.id,
        p_name: f.name.trim(),
        p_phone: f.phone,
        p_address: f.address.trim() || null,
        p_zone_id: f.zone || null,
        p_notes: f.notes.trim() || null,
        p_reminder_days: f.days ? Number(f.days) : null,
        p_bottles_held: Number(f.bottles || 0),
        p_is_active: f.is_active,
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers-db', tenantId] })
      queryClient.invalidateQueries({ queryKey: ['customer-detail', customer.id] })
      queryClient.invalidateQueries({ queryKey: ['reminders', tenantId] })
      onClose()
    },
  })

  const remove = useMutation({
    mutationFn: () => smartDeleteCustomer(customer),
    onSuccess: (outcome) => {
      queryClient.invalidateQueries({ queryKey: ['customers-db', tenantId] })
      queryClient.invalidateQueries({ queryKey: ['reminders', tenantId] })
      onClose()
      if (outcome === 'deleted') navigate('/panel/clientes')
      else queryClient.invalidateQueries({ queryKey: ['customer-detail', customer.id] })
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const nameCheck = personNameSchema.safeParse(f.name)
    if (!nameCheck.success) return setError(nameCheck.error.issues[0]?.message ?? 'Nombre inválido.')
    const phoneCheck = vePhoneSchema.safeParse(f.phone)
    if (!phoneCheck.success) return setError(phoneCheck.error.issues[0]?.message ?? 'Celular inválido.')
    if (f.days && !(Number(f.days) >= 1 && Number(f.days) <= 90)) return setError('Los días para recordar van de 1 a 90.')
    const b = Number(f.bottles || 0)
    if (!Number.isInteger(b) || b < 0 || b > 500) return setError('Los botellones van de 0 a 500.')
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editar cliente</DialogTitle>
          <DialogDescription>Actualiza sus datos, envases prestados o estado.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="cu-name" label="Nombre"><Input id="cu-name" maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: sanitizePersonName(e.target.value) })} /></Field>
            <Field id="cu-phone" label="Celular"><Input id="cu-phone" type="tel" inputMode="numeric" className="font-mono tabular-nums" value={f.phone} onChange={(e) => setF({ ...f, phone: sanitizeVePhone(e.target.value) })} /></Field>
          </div>
          <Field id="cu-address" label="Dirección"><Input id="cu-address" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="cu-zone" label="Zona">
              <Select id="cu-zone" value={f.zone} onChange={(e) => setF({ ...f, zone: e.target.value })}>
                <option value="">—</option>
                {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
              </Select>
            </Field>
            <Field id="cu-bottles" label="Botellones nuestros">
              <Input id="cu-bottles" inputMode="numeric" className="tabular-nums" value={f.bottles} onChange={(e) => setF({ ...f, bottles: e.target.value.replace(/\D/g, '') })} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field id="cu-days" label="Recordar cada (días)">
              <Input id="cu-days" inputMode="numeric" className="tabular-nums" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value.replace(/\D/g, '') })} />
            </Field>
            <label className="flex items-end gap-2 pb-2 text-sm">
              <input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} className="size-4 accent-primary" />
              Cliente activo
            </label>
          </div>
          <Field id="cu-notes" label="Nota"><Input id="cu-notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={300} /></Field>
          <ErrorText>{error ?? (save.isError ? toSpanishError(save.error) : remove.isError ? toSpanishError(remove.error) : null)}</ErrorText>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={remove.isPending || save.isPending}
              onClick={() => {
                if (window.confirm(`¿Eliminar a "${customer.name}"? Si ya tiene compras o pedidos, se archivará conservando su historial.`)) {
                  remove.mutate()
                }
              }}
            >
              <Trash2 aria-hidden /> Eliminar
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
              <Button type="submit" disabled={save.isPending || remove.isPending}>Guardar</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
