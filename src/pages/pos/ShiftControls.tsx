import { useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { LayoutDashboard, Loader2, LogOut } from 'lucide-react'
import { z } from 'zod'
import { useAuth } from '@/auth/context'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ErrorText, Field, Select, WarningBox } from '@/components/Field'
import { InstallAppButton } from '@/components/InstallAppButton'
import { Logo } from '@/components/Logo'
import { parseAmount } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { readShiftSnapshot, saveShiftSnapshot } from './offlinePos'

const REGISTER_KEY = 'pos-register'

export type Shift = { id: string; opened_at: string; opened_by: string; opening_usd: number; opening_ves: number }

const shiftSchema = z
  .object({
    id: z.string(),
    opened_at: z.string(),
    opened_by: z.string(),
    opening_usd: z.coerce.number(),
    opening_ves: z.coerce.number(),
  })
  .nullable()

/** Registers of the company and the one this device uses (remembered per device). */
export function useRegister(tenantId: string, enabled: boolean) {
  const [chosen, setChosen] = useState<string | null>(() => {
    try {
      return localStorage.getItem(REGISTER_KEY)
    } catch {
      return null
    }
  })

  const registers = useQuery({
    queryKey: ['registers', tenantId],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cash_registers')
        .select('id, name')
        .eq('tenant_id', tenantId)
        .eq('is_active', true)
        .order('sort_order')
        .order('name')
      if (error) throw error
      saveShiftSnapshot(tenantId, { registers: data })
      return data
    },
  })

  const cached = useMemo(() => readShiftSnapshot(tenantId)?.registers ?? [], [tenantId])
  const list = registers.data ?? (registers.isError ? cached : [])
  const register = list.find((r) => r.id === chosen) ?? list[0] ?? null

  const choose = (id: string) => {
    setChosen(id)
    try {
      localStorage.setItem(REGISTER_KEY, id)
    } catch {
      // preference only
    }
  }

  return { registers: list, register, choose, loading: registers.isPending && enabled }
}

/** Open shift of a register, as the POS may see it (no expected amounts). */
export function useShift(tenantId: string, registerId: string | undefined) {
  const query = useQuery({
    queryKey: ['shift', tenantId, registerId],
    enabled: !!registerId,
    queryFn: async (): Promise<Shift | null> => {
      const { data, error } = await supabase.rpc('pos_current_shift', {
        p_tenant_id: tenantId,
        p_register_id: registerId!,
      })
      if (error) throw error
      const parsed = shiftSchema.parse(data)
      saveShiftSnapshot(tenantId, {
        shift: parsed ? { ...parsed, register_id: registerId! } : null,
      })
      return parsed
    },
  })

  const cached = useMemo(() => {
    const s = readShiftSnapshot(tenantId)?.shift ?? null
    return s && s.register_id === registerId ? s : null
  }, [tenantId, registerId])

  if (query.isError && cached) {
    return { ...query, data: cached, isError: false, isPending: false }
  }
  return query
}

const amount = (text: string) => {
  const n = parseAmount(text || '0')
  return Number.isFinite(n) && n >= 0 ? n : NaN
}

/** Screen shown when the register has no open shift. */
export function OpenShiftScreen({
  tenantId,
  companyName,
  registers,
  registerId,
  onChooseRegister,
  posToken,
  sellerName,
  onLock,
  onSignOut,
}: {
  tenantId: string
  companyName: string
  registers: { id: string; name: string }[]
  registerId: string
  onChooseRegister: (id: string) => void
  posToken: string | null
  sellerName: string
  onLock?: () => void
  onSignOut: () => void
}) {
  const { membership } = useAuth()
  const isAdmin = membership?.role === 'owner' || membership?.role === 'admin'
  const queryClient = useQueryClient()
  const [usd, setUsd] = useState('')
  const [ves, setVes] = useState('')
  const [error, setError] = useState<string | null>(null)

  const open = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('open_shift', {
        p_tenant_id: tenantId,
        p_register_id: registerId,
        p_opening_usd: amount(usd),
        p_opening_ves: amount(ves),
        p_pos_token: posToken ?? undefined,
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shift', tenantId] })
      queryClient.invalidateQueries({ queryKey: ['cash', tenantId] })
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (Number.isNaN(amount(usd)) || Number.isNaN(amount(ves))) return setError('Escribe montos válidos (0 si no hay).')
    setError(null)
    open.mutate()
  }

  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b bg-card safe-top">
        <div className="flex h-14 items-center justify-between px-5">
          <Logo name={companyName} />
          <div className="flex items-center gap-2">
            <span className="hidden text-sm text-muted-foreground sm:inline">{sellerName}</span>
            <InstallAppButton variant="ghost" size="sm" label="Instalar" />
            {isAdmin && (
              <Button variant="ghost" size="sm" asChild>
                <Link to="/panel">
                  <LayoutDashboard aria-hidden /> Panel
                </Link>
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onLock ?? onSignOut}>
              <LogOut aria-hidden />
              {onLock ? 'Cambiar vendedor' : 'Salir'}
            </Button>
          </div>
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center p-6">
        <form onSubmit={onSubmit} noValidate className="w-full max-w-sm space-y-4 rounded-lg border bg-card p-6">
          <div>
            <h1 className="text-lg font-semibold">Abrir turno de caja</h1>
            <p className="mt-1 text-sm text-muted-foreground">Cuenta el dinero que hay en la caja antes de empezar a vender.</p>
          </div>
          {registers.length > 1 && (
            <Field id="reg" label="Caja">
              <Select id="reg" value={registerId} onChange={(e) => onChooseRegister(e.target.value)}>
                {registers.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field id="open-usd" label="Efectivo $">
              <Input id="open-usd" inputMode="decimal" className="tabular-nums" placeholder="0" value={usd} onChange={(e) => setUsd(e.target.value)} autoFocus />
            </Field>
            <Field id="open-ves" label="Efectivo Bs">
              <Input id="open-ves" inputMode="decimal" className="tabular-nums" placeholder="0" value={ves} onChange={(e) => setVes(e.target.value)} />
            </Field>
          </div>
          <ErrorText>{error ?? (open.isError ? toSpanishError(open.error) : null)}</ErrorText>
          <Button type="submit" size="pos" className="h-12 w-full" disabled={open.isPending}>
            {open.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Abrir turno
          </Button>
        </form>
      </main>
    </div>
  )
}

/** Blind close: the cashier types what they counted; differences are only shown to the owner. */
export function CloseShiftDialog({
  shift,
  pendingSales = 0,
  posToken,
  onClose,
  onClosed,
}: {
  shift: Shift
  /** Sales of this shift still waiting on this device: the count would be wrong. */
  pendingSales?: number
  posToken: string | null
  onClose: () => void
  onClosed: () => void
}) {
  const [values, setValues] = useState({ cashUsd: '', cashVes: '', card: '', mobile: '', usdt: '' })
  const [notes, setNotes] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const close = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('close_shift', {
        p_shift_id: shift.id,
        p_counted_cash_usd: amount(values.cashUsd),
        p_counted_cash_ves: amount(values.cashVes),
        p_counted_card_ves: amount(values.card),
        p_counted_mobile_ves: amount(values.mobile),
        p_counted_usdt: amount(values.usdt),
        p_notes: notes || undefined,
        p_pos_token: posToken ?? undefined,
      })
      if (error) throw error
    },
    onSuccess: () => setDone(true),
  })

  const fields: { key: keyof typeof values; label: string; hint?: string }[] = [
    { key: 'cashUsd', label: 'Efectivo $', hint: 'Incluye el fondo inicial' },
    { key: 'cashVes', label: 'Efectivo Bs', hint: 'Incluye el fondo inicial' },
    { key: 'card', label: 'Punto (Bs)', hint: 'Según el cierre del punto' },
    { key: 'mobile', label: 'Pago móvil (Bs)', hint: 'Lo recibido en el banco' },
    { key: 'usdt', label: 'USDT' },
  ]

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (pendingSales > 0) return
    if (Object.values(values).some((v) => Number.isNaN(amount(v)))) return setError('Revisa los montos (0 si no hubo).')
    setError(null)
    close.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && (done ? onClosed() : onClose())}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        {done ? (
          <>
            <DialogHeader>
              <DialogTitle>Turno cerrado</DialogTitle>
              <DialogDescription>El dueño verá el resumen y si hubo diferencias.</DialogDescription>
            </DialogHeader>
            <div className="flex justify-end">
              <Button onClick={onClosed} autoFocus>
                Listo
              </Button>
            </div>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Cerrar turno</DialogTitle>
              <DialogDescription>Cuenta lo que hay en cada forma de pago y escríbelo. Deja vacío lo que esté en cero.</DialogDescription>
            </DialogHeader>
            <form onSubmit={onSubmit} noValidate className="space-y-3">
              {pendingSales > 0 && (
                <WarningBox>
                  Hay {pendingSales} {pendingSales === 1 ? 'venta' : 'ventas'} de este turno sin enviar. Conéctate a
                  internet y espera a que se envíen antes de cerrar.
                </WarningBox>
              )}
              {fields.map((f) => (
                <Field key={f.key} id={`c-${f.key}`} label={f.label} hint={f.hint}>
                  <Input
                    id={`c-${f.key}`}
                    inputMode="decimal"
                    className="tabular-nums"
                    placeholder="0"
                    value={values[f.key]}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  />
                </Field>
              ))}
              <Field id="c-notes" label="Nota (opcional)">
                <Input id="c-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
              </Field>
              <ErrorText>{error ?? (close.isError ? toSpanishError(close.error) : null)}</ErrorText>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={onClose}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={close.isPending || pendingSales > 0}>
                  {close.isPending && <Loader2 className="animate-spin" aria-hidden />}
                  Cerrar turno
                </Button>
              </div>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function CashMovementDialog({
  shiftId,
  posToken,
  onClose,
}: {
  shiftId: string
  posToken: string | null
  onClose: () => void
}) {
  const [kind, setKind] = useState<'expense' | 'withdrawal' | 'deposit'>('expense')
  const [currency, setCurrency] = useState<'USD' | 'VES'>('USD')
  const [value, setValue] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('add_cash_movement', {
        p_shift_id: shiftId,
        p_kind: kind,
        p_currency: currency,
        p_amount: parseAmount(value),
        p_reason: reason,
        p_pos_token: posToken ?? undefined,
      })
      if (error) throw error
    },
    onSuccess: onClose,
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const n = parseAmount(value)
    if (!Number.isFinite(n) || n <= 0) return setError('Escribe el monto.')
    if (reason.trim().length < 3) return setError('Escribe el motivo.')
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Movimiento de caja</DialogTitle>
          <DialogDescription>Dinero que sale o entra a la caja sin ser una venta.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field id="m-kind" label="Tipo">
              <Select id="m-kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
                <option value="expense">Gasto</option>
                <option value="withdrawal">Retiro</option>
                <option value="deposit">Ingreso</option>
              </Select>
            </Field>
            <Field id="m-cur" label="Moneda">
              <Select id="m-cur" value={currency} onChange={(e) => setCurrency(e.target.value as typeof currency)}>
                <option value="USD">Dólares</option>
                <option value="VES">Bolívares</option>
              </Select>
            </Field>
          </div>
          <Field id="m-amount" label="Monto">
            <Input id="m-amount" inputMode="decimal" className="tabular-nums" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
          </Field>
          <Field id="m-reason" label="Motivo" hint='Por ejemplo "Pago cisterna" o "Retiro del dueño"'>
            <Input id="m-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />
          </Field>
          <ErrorText>{error ?? (save.isError ? toSpanishError(save.error) : null)}</ErrorText>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Guardar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
