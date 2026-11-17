import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { ErrorText, Field } from '@/components/Field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDateTime, formatUsd, formatVes } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'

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

export function CashPage() {
  const { membership } = useAuth()
  const tenantId = membership!.tenant_id
  const [detail, setDetail] = useState<ShiftRow | null>(null)
  const [adding, setAdding] = useState(false)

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
      <div className="mb-6 flex items-start justify-between gap-4">
        <PageHeader title="Caja" description="Turnos de cada caja: lo que se esperaba, lo que se contó y la diferencia." />
        <Button variant="outline" onClick={() => setAdding(true)}>
          <Plus aria-hidden /> Caja
        </Button>
      </div>

      {data.isError && <ErrorText>{toSpanishError(data.error)}</ErrorText>}

      <div className="mb-6 grid gap-2 sm:grid-cols-2">
        {data.isPending && <Skeleton className="h-16" />}
        {data.data?.registers.map((r) => {
          const open = data.data.shifts.find((s) => s.register_id === r.id && s.status === 'open')
          return (
            <div key={r.id} className="rounded-lg border bg-card px-4 py-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">{r.name}</p>
                {!r.is_active ? (
                  <Badge variant="outline">Inactiva</Badge>
                ) : open ? (
                  <Badge variant="success">Abierta</Badge>
                ) : (
                  <Badge variant="secondary">Cerrada</Badge>
                )}
              </div>
              {open && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {person(open.opened_by)} · desde {formatDateTime(open.opened_at)}
                </p>
              )}
            </div>
          )
        })}
      </div>

      <section className="rounded-lg border bg-card">
        <h2 className="border-b px-4 py-3 text-sm font-semibold">Turnos</h2>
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
                    <span className="font-mono text-xs text-muted-foreground">
                      {formatDateTime(s.opened_at)}
                      {s.closed_at ? ` → ${formatDateTime(s.closed_at)}` : ''}
                    </span>
                  </span>
                  {s.status === 'open' ? (
                    <Badge variant="success">Abierto</Badge>
                  ) : diffs.length === 0 ? (
                    <Badge variant="outline">Cuadró</Badge>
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
      {adding && <AddRegisterDialog tenantId={tenantId} onClose={() => setAdding(false)} />}
    </>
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
                  <td className="py-1.5 text-right font-mono">{money(d.expected ?? 0, d.usd)}</td>
                  <td className="py-1.5 text-right font-mono">{money(d.counted ?? 0, d.usd)}</td>
                  <td className={cn('py-1.5 text-right font-mono', d.diff ? 'font-semibold text-warning' : 'text-muted-foreground')}>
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

        <div>
          <h3 className="mb-1 text-sm font-semibold">Movimientos de caja</h3>
          {movements.data?.length === 0 && <p className="text-sm text-muted-foreground">Ninguno.</p>}
          <ul className="space-y-1 text-sm">
            {movements.data?.map((m) => (
              <li key={m.id} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">
                  {KIND[m.kind]}: {m.reason}
                </span>
                <span className="font-mono">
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

function AddRegisterDialog({ tenantId, onClose }: { tenantId: string; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('cash_registers').insert({ tenant_id: tenantId, name: name.trim() })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cash', tenantId] })
      queryClient.invalidateQueries({ queryKey: ['registers', tenantId] })
      onClose()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (name.trim().length < 2) return setError('Ponle un nombre, por ejemplo "Moto 1".')
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nueva caja</DialogTitle>
          <DialogDescription>Una caja por cada lugar donde se guarda dinero (la planta, cada moto).</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <Field id="reg-name" label="Nombre">
            <Input id="reg-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoFocus />
          </Field>
          <ErrorText>{error ?? (save.isError ? toSpanishError(save.error) : null)}</ErrorText>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Crear
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
