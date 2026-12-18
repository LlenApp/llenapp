import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftRight, Download, Loader2, Lock, Pencil, Play, Plus, ShoppingCart, Trash2 } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { ErrorText, Field } from '@/components/Field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { downloadCsv } from '@/lib/csv'
import { formatDateTime, formatQty, formatUsd, formatVes, parseAmount } from '@/lib/format'
import { smartDeleteRegister } from '@/lib/smart-delete'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { CashMovementDialog, CloseShiftDialog } from '@/pages/pos/ShiftControls'
import { CashAdjustmentDialog, CashAdjustments } from './CashAdjustmentDialog'

type ShiftRow = {
  id: string
  register_id: string
  status: string
  opened_by: string
  opened_at: string
  closed_by: string | null
  closed_at: string | null
  opening_usd: number
  opening_ves: number
  expected_cash_usd: number | null
  expected_cash_ves: number | null
  expected_card_ves: number | null
  expected_mobile_ves: number | null
  expected_usdt: number | null
  counted_cash_usd: number | null
  counted_cash_ves: number | null
  counted_card_ves: number | null
  counted_mobile_ves: number | null
  counted_usdt: number | null
  sales_count: number | null
  notes: string | null
}

const LINES = [
  { key: 'cash_usd', label: 'Efectivo $', usd: true },
  { key: 'cash_ves', label: 'Efectivo Bs', usd: false },
  { key: 'card_ves', label: 'Punto', usd: false },
  { key: 'mobile_ves', label: 'Pago móvil', usd: false },
  { key: 'usdt', label: 'USDT', usd: true },
] as const

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v))

/** Differences per method of a closed shift (counted - expected). */
function differences(s: ShiftRow) {
  return LINES.map((l) => {
    const expected = n(s[`expected_${l.key}` as keyof ShiftRow])
    const counted = n(s[`counted_${l.key}` as keyof ShiftRow])
    return { ...l, expected, counted, diff: expected === null || counted === null ? null : Math.round((counted - expected) * 100) / 100 }
  })
}

const money = (value: number, usd: boolean) => (usd ? formatUsd(value) : formatVes(value))

/** Units sold in a shift, per product (19 L, 12 L, 5 L, tapas…), plus the change rounding handed out. */
function useShiftUnits(shiftId: string) {
  return useQuery({
    queryKey: ['shift-units', shiftId],
    queryFn: async () => {
      const [items, sales] = await Promise.all([
        supabase
          .from('sale_items')
          .select('product_name, qty, line_total_usd, sales!inner(shift_id, status)')
          .eq('sales.shift_id', shiftId)
          .eq('sales.status', 'completed'),
        supabase.from('sales').select('change_rounding_ves').eq('shift_id', shiftId).eq('status', 'completed'),
      ])
      if (items.error) throw items.error
      if (sales.error) throw sales.error
      const byProduct = new Map<string, { name: string; qty: number; usd: number }>()
      for (const i of items.data) {
        const row = byProduct.get(i.product_name) ?? { name: i.product_name, qty: 0, usd: 0 }
        row.qty += Number(i.qty)
        row.usd += Number(i.line_total_usd)
        byProduct.set(i.product_name, row)
      }
      const roundingVes = sales.data.reduce((s, x) => s + Number(x.change_rounding_ves), 0)
      return {
        products: [...byProduct.values()].sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name)),
        roundingVes: Math.round(roundingVes * 100) / 100,
      }
    },
  })
}

function ShiftUnits({ shiftId, compact }: { shiftId: string; compact?: boolean }) {
  const units = useShiftUnits(shiftId)
  if (units.isPending) return <Skeleton className={compact ? 'mt-3 h-8' : 'h-24'} />
  if (units.isError) return <ErrorText>{toSpanishError(units.error)}</ErrorText>
  const { products, roundingVes } = units.data

  if (compact) {
    return (
      <div className="mt-3 border-t pt-3">
        <p className="mb-1.5 text-xs font-semibold text-muted-foreground">Vendido en este turno</p>
        {products.length === 0 ? (
          <p className="text-xs text-muted-foreground">Todavía no hay ventas.</p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">
            {products.map((p, i) => (
              <li key={p.name} className={cn('rounded-xl border px-3 py-2.5', i === 0 ? 'border-primary/50 bg-primary/10' : 'bg-background')}>
                <p className={cn('font-display text-2xl leading-none font-extrabold tabular-nums', i === 0 && 'text-primary-text')}>{formatQty(p.qty)}</p>
                <p className="mt-1 truncate text-xs font-medium text-muted-foreground">{p.name}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    )
  }

  return (
    <div>
      <h3 className="mb-1 text-sm font-semibold">Productos vendidos</h3>
      {products.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ninguno.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 font-normal">Producto</th>
              <th className="py-1 text-right font-normal">Unidades</th>
              <th className="py-1 text-right font-normal">Monto</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {products.map((p) => (
              <tr key={p.name}>
                <td className="py-1.5">
                  {p.name}
                  <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden>
                    <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.max(4, (p.qty / products[0].qty) * 100)}%` }} />
                  </span>
                </td>
                <td className="py-1.5 text-right font-mono text-base font-bold tabular-nums">{formatQty(p.qty)}</td>
                <td className="py-1.5 text-right tabular-nums">{formatUsd(p.usd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {roundingVes !== 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          Redondeo de vuelto en Bs: {roundingVes > 0 ? `se entregaron ${formatVes(roundingVes)} de más` : `se entregaron ${formatVes(-roundingVes)} de menos`}.
        </p>
      )}
    </div>
  )
}

export function CashPage() {
  const { membership, hasModule } = useAuth()
  const tenantId = membership!.tenant_id
  const queryClient = useQueryClient()
  const [detail, setDetail] = useState<ShiftRow | null>(null)
  const [editingReg, setEditingReg] = useState<{ id: string; name: string; is_active: boolean } | 'new' | null>(null)
  const [openingFor, setOpeningFor] = useState<{ id: string; name: string } | null>(null)
  const [movementFor, setMovementFor] = useState<string | null>(null)
  const [closingShift, setClosingShift] = useState<ShiftRow | null>(null)
  const [adjustingShift, setAdjustingShift] = useState<string | null>(null)
  const [showInactive, setShowInactive] = useState(false)

  const data = useQuery({
    queryKey: ['cash', tenantId],
    queryFn: async () => {
      const [registers, shifts] = await Promise.all([
        supabase.from('cash_registers').select('id, name, is_active').eq('tenant_id', tenantId).order('sort_order').order('name'),
        supabase.from('cash_shifts').select('*').eq('tenant_id', tenantId).order('opened_at', { ascending: false }).limit(60),
      ])
      if (registers.error) throw registers.error
      if (shifts.error) throw shifts.error
      const people = [...new Set(shifts.data.flatMap((s) => [s.opened_by, s.closed_by]).filter(Boolean))] as string[]
      const { data: profiles } = people.length
        ? await supabase.from('profiles').select('id, full_name').in('id', people)
        : { data: [] as { id: string; full_name: string }[] }
      return {
        registers: registers.data,
        shifts: shifts.data as unknown as ShiftRow[],
        names: new Map((profiles ?? []).map((p) => [p.id, p.full_name || 'Sin nombre'])),
      }
    },
  })

  const regName = (id: string) => data.data?.registers.find((r) => r.id === id)?.name ?? 'Caja'
  const person = (id: string | null) => (id ? (data.data?.names.get(id) ?? '') : '')

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <PageHeader title="Caja" description="Turnos de cada caja: apertura, gastos o retiros y cuadre al cerrar." />
        <div className="flex gap-2">
          {hasModule('pos') && (
            <Button asChild size="sm">
              <Link to="/pos">
                <ShoppingCart aria-hidden /> Punto de venta
              </Link>
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => setEditingReg('new')}>
            <Plus aria-hidden /> Nueva caja
          </Button>
        </div>
      </div>

      {data.isError && <ErrorText>{toSpanishError(data.error)}</ErrorText>}

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        {data.isPending && <Skeleton className="h-24" />}
        {(data.data?.registers ?? [])
          .filter((r) => showInactive || r.is_active)
          .map((r) => {
            const open = data.data!.shifts.find((s) => s.register_id === r.id && s.status === 'open')
            return (
              <div key={r.id} className="rounded-2xl border border-border/80 bg-card p-5">
                <div className="flex items-center justify-between gap-2">
                  <p className={cn('truncate text-sm font-bold font-display', !r.is_active && 'text-muted-foreground line-through')}>{r.name}</p>
                  <div className="flex items-center gap-1.5">
                    {!r.is_active ? (
                      <Badge variant="outline">Inactiva</Badge>
                    ) : open ? (
                      <Badge variant="success">Abierta</Badge>
                    ) : (
                      <Badge variant="neutral">Cerrada</Badge>
                    )}
                    <Button variant="ghost" size="icon-sm" aria-label={`Editar ${r.name}`} onClick={() => setEditingReg(r)}>
                      <Pencil />
                    </Button>
                  </div>
                </div>
                {open ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {person(open.opened_by)} · desde {formatDateTime(open.opened_at)}
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {r.is_active ? 'Sin turno abierto en este momento.' : 'Caja archivada.'}
                  </p>
                )}
                {open && <ShiftUnits shiftId={open.id} compact />}
                {r.is_active && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {open ? (
                      <>
                        <Button size="sm" variant="outline" onClick={() => setMovementFor(open.id)}>
                          <ArrowLeftRight aria-hidden /> Movimiento
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setAdjustingShift(open.id)}>Ajuste financiero</Button>
                        {hasModule('pos') && <Button size="sm" variant="outline" asChild>
                          <Link to={`/panel/pagos?turno=${open.id}`}>Revisar pagos del turno</Link>
                        </Button>}
                        <Button size="sm" variant="outline" onClick={() => setClosingShift(open)}>
                          <Lock aria-hidden /> Cerrar turno
                        </Button>
                      </>
                    ) : (
                      <Button size="sm" onClick={() => setOpeningFor(r)}>
                        <Play aria-hidden /> Abrir turno
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        {data.data && data.data.registers.filter((r) => showInactive || r.is_active).length === 0 && (
          <div className="rounded-2xl border border-border/80 bg-card p-6 text-sm text-muted-foreground sm:col-span-2">
            No tienes cajas activas. Crea la primera con <strong>Nueva caja</strong> para abrir turnos y cobrar en el POS.
          </div>
        )}
      </div>
      {(data.data?.registers ?? []).some((r) => !r.is_active) && (
        <div className="mb-4">
          <Button variant="ghost" size="sm" onClick={() => setShowInactive((s) => !s)}>
            {showInactive ? 'Ocultar cajas inactivas' : `Ver cajas inactivas (${data.data!.registers.filter((r) => !r.is_active).length})`}
          </Button>
        </div>
      )}

      <section className="rounded-2xl border border-border/80 bg-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-border/60 px-5 py-3">
          <h2 className="text-base font-bold font-display">Turnos</h2>
          <Button
            variant="ghost"
            size="sm"
            disabled={(data.data?.shifts.length ?? 0) === 0}
            title="Descargar turnos para Excel"
            onClick={() =>
              downloadCsv(
                `turnos_caja_${new Date().toISOString().slice(0, 10)}`,
                ['Caja', 'Estado', 'Abrió', 'Apertura', 'Cierre', 'Ventas', 'Esperado USD', 'Contado USD', 'Esperado Bs', 'Contado Bs', 'Nota'],
                (data.data?.shifts ?? []).map((s) => [
                  regName(s.register_id),
                  s.status === 'open' ? 'Abierto' : 'Cerrado',
                  person(s.opened_by),
                  s.opened_at.slice(0, 16).replace('T', ' '),
                  s.closed_at ? s.closed_at.slice(0, 16).replace('T', ' ') : '',
                  s.sales_count ?? 0,
                  s.expected_cash_usd,
                  s.counted_cash_usd,
                  s.expected_cash_ves,
                  s.counted_cash_ves,
                  s.notes,
                ]),
              )
            }
          >
            <Download aria-hidden /> CSV
          </Button>
        </div>
        <ul className="divide-y">
          {data.data?.shifts.map((s) => {
            const diffs = s.status === 'closed' ? differences(s).filter((d) => d.diff !== null && d.diff !== 0) : []
            return (
              <li key={s.id}>
                <button type="button" onClick={() => setDetail(s)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-secondary">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">
                      {regName(s.register_id)} · {person(s.opened_by)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(s.opened_at)}
                      {s.closed_at ? ` → ${formatDateTime(s.closed_at)}` : ''}
                    </span>
                  </span>
                  {s.status === 'open' ? (
                    <Badge variant="success">Abierto</Badge>
                  ) : diffs.length === 0 ? (
                    <Badge variant="success">Cuadró</Badge>
                  ) : (
                    <Badge variant="warning">
                      {diffs.map((d) => `${d.diff! > 0 ? '+' : ''}${money(d.diff!, d.usd)}`).join(' · ')}
                    </Badge>
                  )}
                </button>
              </li>
            )
          })}
          {data.data?.shifts.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Aún no hay turnos.</li>}
        </ul>
      </section>

      {detail && (
        <ShiftDetail shift={detail} register={regName(detail.register_id)} person={person} onClose={() => setDetail(null)} />
      )}
      {editingReg && (
        <RegisterDialog
          tenantId={tenantId}
          register={editingReg === 'new' ? null : editingReg}
          onClose={() => setEditingReg(null)}
        />
      )}
      {openingFor && (
        <OpenShiftDialog
          tenantId={tenantId}
          register={openingFor}
          onClose={() => setOpeningFor(null)}
          onOpened={() => {
            setOpeningFor(null)
            queryClient.invalidateQueries({ queryKey: ['cash', tenantId] })
            queryClient.invalidateQueries({ queryKey: ['shift', tenantId] })
          }}
        />
      )}
      {adjustingShift && <CashAdjustmentDialog shiftId={adjustingShift} onClose={() => setAdjustingShift(null)} />}
      {movementFor && (
        <CashMovementDialog
          shiftId={movementFor}
          posToken={null}
          onClose={() => {
            setMovementFor(null)
            queryClient.invalidateQueries({ queryKey: ['cash', tenantId] })
            queryClient.invalidateQueries({ queryKey: ['cash-movements', movementFor] })
          }}
        />
      )}
      {closingShift && (
        <CloseShiftDialog
          shift={{
            id: closingShift.id,
            opened_at: closingShift.opened_at,
            opened_by: closingShift.opened_by,
            opening_usd: Number(closingShift.opening_usd),
            opening_ves: Number(closingShift.opening_ves),
          }}
          posToken={null}
          onClose={() => setClosingShift(null)}
          onClosed={() => {
            setClosingShift(null)
            queryClient.invalidateQueries({ queryKey: ['cash', tenantId] })
            queryClient.invalidateQueries({ queryKey: ['shift', tenantId] })
          }}
        />
      )}
    </>
  )
}

function OpenShiftDialog({
  tenantId,
  register,
  onClose,
  onOpened,
}: {
  tenantId: string
  register: { id: string; name: string }
  onClose: () => void
  onOpened: () => void
}) {
  const [usd, setUsd] = useState('')
  const [ves, setVes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const parse = (v: string) => {
    const num = parseAmount(v || '0')
    return Number.isFinite(num) && num >= 0 ? num : NaN
  }

  const open = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('open_shift', {
        p_tenant_id: tenantId,
        p_register_id: register.id,
        p_opening_usd: parse(usd),
        p_opening_ves: parse(ves),
      })
      if (error) throw error
    },
    onSuccess: onOpened,
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (Number.isNaN(parse(usd)) || Number.isNaN(parse(ves))) return setError('Escribe montos válidos (0 si no hay).')
    setError(null)
    open.mutate()
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Abrir turno · {register.name}</DialogTitle>
          <DialogDescription>Registra el fondo inicial en efectivo antes de vender o cobrar pedidos.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field id="co-usd" label="Efectivo inicial $">
              <Input id="co-usd" inputMode="decimal" className="tabular-nums" placeholder="0" value={usd} onChange={(e) => setUsd(e.target.value)} autoFocus />
            </Field>
            <Field id="co-ves" label="Efectivo inicial Bs">
              <Input id="co-ves" inputMode="decimal" className="tabular-nums" placeholder="0" value={ves} onChange={(e) => setVes(e.target.value)} />
            </Field>
          </div>
          <ErrorText>{error ?? (open.isError ? toSpanishError(open.error) : null)}</ErrorText>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={open.isPending}>
              {open.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Abrir turno
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ShiftDetail({
  shift,
  register,
  person,
  onClose,
}: {
  shift: ShiftRow
  register: string
  person: (id: string | null) => string
  onClose: () => void
}) {
  const { hasModule } = useAuth()
  const movements = useQuery({
    queryKey: ['cash-movements', shift.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cash_movements')
        .select('id, kind, currency, amount, reason, created_at')
        .eq('shift_id', shift.id)
        .order('created_at')
      if (error) throw error
      return data
    },
  })

  const KIND = { expense: 'Gasto', withdrawal: 'Retiro', deposit: 'Ingreso' } as Record<string, string>
  const closed = shift.status === 'closed'

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {register} · {closed ? 'turno cerrado' : 'turno abierto'}
          </DialogTitle>
          <DialogDescription>
            Abrió {person(shift.opened_by)} el {formatDateTime(shift.opened_at)} con {formatUsd(Number(shift.opening_usd))} y{' '}
            {formatVes(Number(shift.opening_ves))}.
            {closed && ` Cerró ${person(shift.closed_by)} el ${formatDateTime(shift.closed_at!)}. ${shift.sales_count} ventas.`}
          </DialogDescription>
        </DialogHeader>

        {closed ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 font-normal">Forma</th>
                <th className="py-1 text-right font-normal">Esperado</th>
                <th className="py-1 text-right font-normal">Contado</th>
                <th className="py-1 text-right font-normal">Diferencia</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {differences(shift).map((d) => (
                <tr key={d.key}>
                  <td className="py-1.5">{d.label}</td>
                  <td className="py-1.5 text-right">{money(d.expected ?? 0, d.usd)}</td>
                  <td className="py-1.5 text-right">{money(d.counted ?? 0, d.usd)}</td>
                  <td className={cn('py-1.5 text-right', d.diff ? 'font-semibold text-warning' : 'text-muted-foreground')}>
                    {d.diff ? `${d.diff > 0 ? '+' : ''}${money(d.diff, d.usd)}` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted-foreground">Lo esperado se calcula al cerrar el turno.</p>
        )}

        {shift.notes && <p className="text-sm">Nota: {shift.notes}</p>}

        <ShiftUnits shiftId={shift.id} />
        <CashAdjustments shiftId={shift.id} />

        {hasModule('pos') && <Button size="sm" variant="outline" asChild>
          <Link to={`/panel/pagos?turno=${shift.id}`}>Revisar pagos del turno</Link>
        </Button>}

        <div>
          <h3 className="mb-1 text-sm font-semibold">Movimientos de caja</h3>
          {movements.data?.length === 0 && <p className="text-sm text-muted-foreground">Ninguno.</p>}
          <ul className="space-y-1 text-sm">
            {movements.data?.map((m) => (
              <li key={m.id} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">
                  {KIND[m.kind]}: {m.reason}
                </span>
                <span className="tabular-nums">
                  {m.kind === 'deposit' ? '+' : '−'}
                  {m.currency === 'USD' ? formatUsd(Number(m.amount)) : formatVes(Number(m.amount))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function RegisterDialog({
  tenantId,
  register,
  onClose,
}: {
  tenantId: string
  register: { id: string; name: string; is_active: boolean } | null
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(register?.name ?? '')
  const [active, setActive] = useState(register?.is_active ?? true)
  const [error, setError] = useState<string | null>(null)

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['cash', tenantId] })
    queryClient.invalidateQueries({ queryKey: ['registers', tenantId] })
    queryClient.invalidateQueries({ queryKey: ['setup-registers', tenantId] })
  }

  const save = useMutation({
    mutationFn: async () => {
      const res = register
        ? await supabase.from('cash_registers').update({ name: name.trim(), is_active: active }).eq('id', register.id)
        : await supabase.from('cash_registers').insert({ tenant_id: tenantId, name: name.trim() })
      if (res.error) throw res.error
    },
    onSuccess: () => {
      invalidate()
      onClose()
    },
  })

  const remove = useMutation({
    mutationFn: () => smartDeleteRegister(register!.id),
    onSuccess: () => {
      invalidate()
      onClose()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (name.trim().length < 2) return setError('Ponle un nombre, por ejemplo "Caja principal" o "Moto 1".')
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{register ? 'Editar caja' : 'Nueva caja'}</DialogTitle>
          <DialogDescription>Una caja por cada lugar donde se guarda dinero (la planta, cada moto).</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <Field id="reg-name" label="Nombre">
            <Input id="reg-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus />
          </Field>
          {register && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-4 accent-primary" />
              Activa (disponible para abrir turnos)
            </label>
          )}
          <ErrorText>{error ?? (save.isError ? toSpanishError(save.error) : remove.isError ? toSpanishError(remove.error) : null)}</ErrorText>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {register ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={remove.isPending || save.isPending}
                onClick={() => {
                  if (window.confirm(`¿Eliminar la caja "${register.name}"? Si ya tuvo turnos cerrados, quedará inactiva para conservar el historial.`)) {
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
                {register ? 'Guardar' : 'Crear'}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
