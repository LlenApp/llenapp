import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRightLeft, Droplets, Pencil, Plus, Snowflake, Trash2, Truck } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { ErrorText, Field, Select } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDateTime, formatLiters, parseAmount } from '@/lib/format'
import { useProducts, useTanks, type Tank } from '@/lib/queries'
import { smartDeleteTank } from '@/lib/smart-delete'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'

type Action =
  | { kind: 'fill' }
  | { kind: 'filter' }
  | { kind: 'produce' }
  | { kind: 'adjust'; tank: Tank }
  | { kind: 'tank'; tank: Tank | null }

const MOVEMENT_LABELS: Record<string, string> = {
  cistern_fill: 'Cisterna',
  filtration_out: 'Filtrado (sale)',
  filtration_in: 'Filtrado (entra)',
  sale: 'Venta',
  sale_void: 'Anulación',
  production: 'Producción',
  adjustment: 'Ajuste',
}

export function WaterPage() {
  const { membership } = useAuth()
  const tenantId = membership!.tenant_id
  const tanks = useTanks(tenantId)
  const [action, setAction] = useState<Action | null>(null)
  const [showArchived, setShowArchived] = useState(false)

  const movements = useQuery({
    queryKey: ['water-movements', tenantId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('water_movements')
        .select('id, kind, liters, level_after, note, created_at, tank:tanks(name)')
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false })
        .limit(30)
      if (error) throw error
      return data
    },
  })

  const active = (tanks.data ?? []).filter((t) => t.is_active)
  const archived = (tanks.data ?? []).filter((t) => !t.is_active)
  const filtered = active.filter((t) => t.water_type === 'filtered')
  const raw = active.filter((t) => t.water_type === 'raw')
  const sum = (list: Tank[], k: 'level_l' | 'capacity_l') => list.reduce((s, t) => s + t[k], 0)

  return (
    <>
      <PageHeader title="Agua" description="Niveles de los tanques. Las ventas descuentan de los filtrados como un grupo." />

      <div className="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Button variant="outline" className="h-12" onClick={() => setAction({ kind: 'fill' })}>
          <Truck aria-hidden /> Cisterna
        </Button>
        <Button variant="outline" className="h-12" onClick={() => setAction({ kind: 'filter' })}>
          <ArrowRightLeft aria-hidden /> Filtrado
        </Button>
        <Button variant="outline" className="h-12" onClick={() => setAction({ kind: 'produce' })}>
          <Snowflake aria-hidden /> Hielo
        </Button>
        <Button variant="outline" className="h-12 rounded-xl border-border/80" onClick={() => setAction({ kind: 'tank', tank: null })}>
          <Plus aria-hidden /> Tanque
        </Button>
      </div>

      {tanks.isPending ? (
        <Skeleton className="h-48" />
      ) : (
        <div className="space-y-6">
          <TankGroup
            title="Filtrada"
            level={sum(filtered, 'level_l')}
            capacity={sum(filtered, 'capacity_l')}
            tanks={filtered}
            onEdit={(tank) => setAction({ kind: 'tank', tank })}
            onAdjust={(tank) => setAction({ kind: 'adjust', tank })}
          />
          <TankGroup
            title="Cruda"
            level={sum(raw, 'level_l')}
            capacity={sum(raw, 'capacity_l')}
            tanks={raw}
            onEdit={(tank) => setAction({ kind: 'tank', tank })}
            onAdjust={(tank) => setAction({ kind: 'adjust', tank })}
          />
          {archived.length > 0 && (
            <div>
              <Button variant="ghost" size="sm" onClick={() => setShowArchived((s) => !s)}>
                {showArchived ? 'Ocultar tanques fuera de uso' : `Ver tanques fuera de uso (${archived.length})`}
              </Button>
              {showArchived && (
                <div className="mt-2">
                  <TankGroup
                    title="Fuera de uso"
                    level={sum(archived, 'level_l')}
                    capacity={sum(archived, 'capacity_l')}
                    tanks={archived}
                    onEdit={(tank) => setAction({ kind: 'tank', tank })}
                    onAdjust={(tank) => setAction({ kind: 'adjust', tank })}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <section className="mt-6 rounded-2xl border border-border/80 bg-card overflow-hidden">
        <h2 className="border-b border-border/60 px-5 py-3.5 text-base font-bold font-display">Últimos movimientos</h2>
        <ul className="divide-y divide-border/50">
          {movements.data?.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
              <div className="min-w-0">
                <p>
                  {MOVEMENT_LABELS[m.kind] ?? m.kind} · {m.tank?.name}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {formatDateTime(m.created_at)}
                  {m.note ? ` · ${m.note}` : ''}
                </p>
              </div>
              <span className={cn('tabular-nums', Number(m.liters) < 0 ? 'text-foreground' : 'text-primary-text')}>
                {Number(m.liters) > 0 ? '+' : ''}
                {formatLiters(Number(m.liters))}
              </span>
            </li>
          ))}
          {movements.data?.length === 0 && <li className="px-4 py-3 text-sm text-muted-foreground">Sin movimientos.</li>}
        </ul>
      </section>

      {action && <ActionDialog tenantId={tenantId} action={action} tanks={active} onClose={() => setAction(null)} />}
    </>
  )
}

function TankGroup({
  title,
  level,
  capacity,
  tanks,
  onEdit,
  onAdjust,
}: {
  title: string
  level: number
  capacity: number
  tanks: Tank[]
  onEdit: (t: Tank) => void
  onAdjust: (t: Tank) => void
}) {
  return (
    <section className="rounded-2xl border border-border/80 bg-card overflow-hidden">
      <div className="flex items-baseline justify-between border-b border-border/60 px-5 py-3.5">
        <h2 className="text-base font-bold font-display">Agua {title.toLowerCase()}</h2>
        <p className="text-sm font-mono tabular-nums">
          {formatLiters(level)} <span className="text-muted-foreground">/ {formatLiters(capacity)}</span>
        </p>
      </div>
      <ul className="divide-y divide-border/50">
        {tanks.map((t) => {
          const pct = Math.max(0, Math.min(100, (t.level_l / t.capacity_l) * 100))
          const negative = t.level_l < 0
          return (
            <li key={t.id} className="flex items-center gap-3 px-5 py-3.5">
              <div className="w-24 shrink-0">
                <p className="truncate text-sm font-medium">{t.name}</p>
                <p className="text-xs text-muted-foreground font-mono tabular-nums">{formatLiters(t.capacity_l)}</p>
              </div>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted/60" aria-hidden>
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
              </div>
              <span className={cn('w-20 text-right text-sm font-mono tabular-nums', negative && 'text-warning')}>
                {formatLiters(t.level_l)}
              </span>
              <Button variant="ghost" size="icon-sm" aria-label={`Medir ${t.name}`} title="Ajustar nivel medido" onClick={() => onAdjust(t)}>
                <Droplets />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={`Editar ${t.name}`} onClick={() => onEdit(t)}>
                <Pencil />
              </Button>
            </li>
          )
        })}
        {tanks.length === 0 && <li className="px-4 py-3 text-sm text-muted-foreground">No hay tanques.</li>}
      </ul>
    </section>
  )
}

function ActionDialog({
  tenantId,
  action,
  tanks,
  onClose,
}: {
  tenantId: string
  action: Action
  tanks: Tank[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const products = useProducts(tenantId, true)
  const producible = (products.data ?? []).filter((p) => p.is_active && p.recipe?.consumed_at === 'production')
  const raw = tanks.filter((t) => t.water_type === 'raw')
  const filtered = tanks.filter((t) => t.water_type === 'filtered')

  const editTank = action.kind === 'tank' ? action.tank : null
  const [a, setA] = useState(() => {
    if (action.kind === 'adjust') return action.tank.id
    if (action.kind === 'fill' || action.kind === 'filter') return raw[0]?.id ?? ''
    return ''
  })
  const [b, setB] = useState(filtered[0]?.id ?? '')
  const [product, setProduct] = useState('')
  const [amount, setAmount] = useState(action.kind === 'adjust' ? String(Math.max(action.tank.level_l, 0)) : '')
  const [text, setText] = useState(editTank?.name ?? '')
  const [capacity, setCapacity] = useState(editTank ? String(editTank.capacity_l) : '')
  const [kind, setKind] = useState<'raw' | 'filtered'>(editTank?.water_type ?? 'raw')
  const [activeFlag, setActiveFlag] = useState(editTank?.is_active ?? true)
  const [error, setError] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: async () => {
      const n = parseAmount(amount)
      let res
      switch (action.kind) {
        case 'fill':
          res = await supabase.rpc('record_cistern_fill', { p_tank_id: a, p_liters: n, p_note: text || undefined })
          break
        case 'filter':
          res = await supabase.rpc('record_filtration', { p_from_tank_id: a, p_to_tank_id: b, p_liters: n })
          break
        case 'produce':
          res = await supabase.rpc('record_production', { p_product_id: product || producible[0]?.id, p_qty: n })
          break
        case 'adjust':
          res = await supabase.rpc('adjust_tank_level', { p_tank_id: a, p_level_l: n, p_reason: text })
          break
        case 'tank': {
          const row = { name: text.trim(), capacity_l: parseAmount(capacity), water_type: kind, is_active: activeFlag }
          res = editTank
            ? await supabase.from('tanks').update(row).eq('id', editTank.id)
            : await supabase.from('tanks').insert({ ...row, tenant_id: tenantId })
          break
        }
      }
      if (res.error) throw res.error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tanks', tenantId] })
      queryClient.invalidateQueries({ queryKey: ['water-movements', tenantId] })
      queryClient.invalidateQueries({ queryKey: ['products', tenantId] })
      onClose()
    },
  })

  const remove = useMutation({
    mutationFn: () => smartDeleteTank(editTank!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tanks', tenantId] })
      onClose()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (action.kind === 'tank') {
      const cap = parseAmount(capacity)
      if (text.trim().length < 1) return setError('Ponle un nombre al tanque.')
      if (!Number.isFinite(cap) || cap <= 0) return setError('Escribe la capacidad en litros.')
    } else {
      const n = parseAmount(amount)
      if (!Number.isFinite(n) || n < 0 || (action.kind !== 'adjust' && n === 0)) return setError('Escribe una cantidad válida.')
      if (action.kind === 'adjust' && text.trim().length < 3) return setError('Escribe el motivo del ajuste.')
      if (action.kind === 'produce' && !(product || producible[0])) return setError('No hay productos que se produzcan por lotes.')
    }
    setError(null)
    save.mutate()
  }

  const titles: Record<Action['kind'], [string, string]> = {
    fill: ['Llegó la cisterna', 'Suma litros a un tanque de agua cruda.'],
    filter: ['Filtrado', 'Pasa agua de un tanque crudo a uno filtrado.'],
    produce: ['Producción de hielo', 'Descuenta agua filtrada y suma bolsas a la existencia.'],
    adjust: ['Ajustar nivel', 'Escribe lo que mediste en el tanque. La diferencia queda registrada.'],
    tank: [editTank ? 'Editar tanque' : 'Nuevo tanque', 'Los niveles solo cambian con movimientos.'],
  }
  const [title, description] = titles[action.kind]
  const tankOption = (t: Tank) => (
    <option key={t.id} value={t.id}>
      {t.name} ({formatLiters(t.level_l)} de {formatLiters(t.capacity_l)})
    </option>
  )

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {(action.kind === 'fill' || action.kind === 'filter') && (
            <Field id="w-a" label={action.kind === 'fill' ? 'Tanque' : 'Desde (crudo)'}>
              <Select id="w-a" value={a} onChange={(e) => setA(e.target.value)}>
                {raw.map(tankOption)}
              </Select>
            </Field>
          )}
          {action.kind === 'filter' && (
            <Field id="w-b" label="Hacia (filtrado)">
              <Select id="w-b" value={b} onChange={(e) => setB(e.target.value)}>
                {filtered.map(tankOption)}
              </Select>
            </Field>
          )}
          {action.kind === 'produce' && (
            <Field id="w-p" label="Producto">
              <Select id="w-p" value={product || producible[0]?.id || ''} onChange={(e) => setProduct(e.target.value)}>
                {producible.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatLiters(p.recipe!.liters_per_unit)} c/u)
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {action.kind === 'tank' ? (
            <>
              <Field id="w-name" label="Nombre">
                <Input id="w-name" value={text} onChange={(e) => setText(e.target.value)} maxLength={40} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field id="w-cap" label="Capacidad (L)">
                  <Input id="w-cap" inputMode="decimal" className="tabular-nums" value={capacity} onChange={(e) => setCapacity(e.target.value)} />
                </Field>
                <Field id="w-kind" label="Tipo">
                  <Select id="w-kind" value={kind} onChange={(e) => setKind(e.target.value as 'raw' | 'filtered')}>
                    <option value="raw">Cruda</option>
                    <option value="filtered">Filtrada</option>
                  </Select>
                </Field>
              </div>
              {editTank && (
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={activeFlag} onChange={(e) => setActiveFlag(e.target.checked)} className="size-4 accent-primary" />
                  En uso
                </label>
              )}
            </>
          ) : (
            <Field
              id="w-amount"
              label={action.kind === 'produce' ? 'Cantidad (bolsas)' : action.kind === 'adjust' ? 'Nivel medido (L)' : 'Litros'}
            >
              <Input id="w-amount" inputMode="decimal" className="tabular-nums" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
            </Field>
          )}
          {(action.kind === 'adjust' || action.kind === 'fill') && (
            <Field id="w-note" label={action.kind === 'adjust' ? 'Motivo' : 'Nota (opcional)'}>
              <Input id="w-note" value={text} onChange={(e) => setText(e.target.value)} maxLength={200} />
            </Field>
          )}
          <ErrorText>
            {error ?? (save.isError ? toSpanishError(save.error) : remove.isError ? toSpanishError(remove.error) : null)}
          </ErrorText>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {editTank ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={remove.isPending || save.isPending}
                onClick={() => {
                  if (window.confirm(`¿Eliminar el tanque "${editTank.name}"? Si ya tiene movimientos de agua, quedará fuera de uso.`)) {
                    remove.mutate()
                  }
                }}
              >
                <Trash2 aria-hidden /> Eliminar
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" disabled={save.isPending || remove.isPending}>
                Guardar
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
