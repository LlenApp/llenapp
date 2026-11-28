import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeftRight, FlaskConical, LayoutDashboard, Lock, LogOut, Minus, Plus, Trash2, Truck, Vault } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '@/auth/context'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Logo } from '@/components/Logo'
import { WarningBox } from '@/components/Field'
import { noteSchema, type Note } from '@/components/DeliveryNote'
import { formatQty, formatRate, formatTime, formatUsd, formatVes, round2 } from '@/lib/format'
import { useCurrentRate, useProducts, type Product } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { isNetworkError, toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { PinLock, type PosSession } from './PinLock'
import { PaymentPanel, type PaymentResult } from './PaymentPanel'
import { NoteScreen } from './NoteScreen'
import { CashMovementDialog, CloseShiftDialog, OpenShiftScreen, useRegister, useShift, type Shift } from './ShiftControls'

type CartLine = { product: Product; qty: number }

const IDLE_LOCK_MS = 3 * 60_000

export function PosPage() {
  const { membership, user, signOut, hasModule } = useAuth()
  const tenantId = membership!.tenant_id
  const isStation = membership!.role === 'station'

  // PIN session lives only in memory: closing the tab locks the POS.
  const [session, setSession] = useState<PosSession | null>(null)

  const lock = useCallback(async () => {
    if (session) await supabase.rpc('pos_lock', { p_pos_token: session.token })
    setSession(null)
  }, [session])

  // Auto-lock a shared device after inactivity.
  useEffect(() => {
    if (!isStation || !session) return
    let timer = window.setTimeout(lock, IDLE_LOCK_MS)
    const reset = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(lock, IDLE_LOCK_MS)
    }
    window.addEventListener('keydown', reset)
    window.addEventListener('pointerdown', reset)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', reset)
      window.removeEventListener('pointerdown', reset)
    }
  }, [isStation, session, lock])

  // Cash control: when the module is on, sales need an open shift on this device's register.
  const cashOn = hasModule('cash')
  const { registers, register, choose, loading: registersLoading } = useRegister(tenantId, cashOn)
  const shift = useShift(tenantId, cashOn ? register?.id : undefined)

  if (isStation && !session) {
    return (
      <PinLock tenantId={tenantId} companyName={membership!.tenant_name} onUnlock={setSession} onSignOut={signOut} />
    )
  }

  const sellerName = session?.sellerName ?? user?.full_name ?? ''
  const posToken = session?.token ?? null

  if (cashOn) {
    if (registersLoading || (register && shift.isPending)) {
      return (
        <div className="flex min-h-svh items-center justify-center" aria-busy="true">
          <Skeleton className="h-48 w-full max-w-sm" />
        </div>
      )
    }
    if (!register) {
      const canConfigure = membership!.role === 'owner' || membership!.role === 'admin'
      return (
        <div className="flex min-h-svh flex-col">
          <header className="flex h-14 items-center justify-between border-b bg-card px-4">
            <Logo name={membership!.tenant_name} />
            <div className="flex items-center gap-2">
              {canConfigure && (
                <Button variant="outline" size="sm" asChild>
                  <Link to="/panel/caja">Ir a Caja</Link>
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={signOut}>
                <LogOut aria-hidden /> Salir
              </Button>
            </div>
          </header>
          <div className="flex flex-1 items-center justify-center p-6 text-center">
            <div className="max-w-sm space-y-4">
              <p className="text-sm text-muted-foreground">
                No hay ninguna caja activa. {canConfigure ? 'Crea o activa una caja para empezar a vender.' : 'El dueño debe crear o activar una en Panel → Caja.'}
              </p>
              {canConfigure && (
                <Button asChild>
                  <Link to="/panel/caja">Configurar caja</Link>
                </Button>
              )}
            </div>
          </div>
        </div>
      )
    }
    if (!shift.data) {
      return (
        <OpenShiftScreen
          tenantId={tenantId}
          companyName={membership!.tenant_name}
          registers={registers}
          registerId={register.id}
          onChooseRegister={choose}
          posToken={posToken}
          sellerName={sellerName}
          onLock={isStation ? lock : undefined}
          onSignOut={signOut}
        />
      )
    }
  }

  return (
    <SaleScreen
      tenantId={tenantId}
      companyName={membership!.tenant_name}
      sellerName={sellerName}
      posToken={posToken}
      registerId={cashOn ? register?.id ?? null : null}
      registerName={cashOn && registers.length > 1 ? register?.name ?? null : null}
      shift={cashOn ? shift.data ?? null : null}
      onLock={isStation ? lock : undefined}
      onSignOut={signOut}
      onSessionExpired={() => setSession(null)}
    />
  )
}

function SaleScreen({
  tenantId,
  companyName,
  sellerName,
  posToken,
  registerId,
  registerName,
  shift,
  onLock,
  onSignOut,
  onSessionExpired,
}: {
  tenantId: string
  companyName: string
  sellerName: string
  posToken: string | null
  registerId: string | null
  registerName: string | null
  shift: Shift | null
  onLock?: () => void
  onSignOut: () => void
  onSessionExpired: () => void
}) {
  const queryClient = useQueryClient()
  const { membership, hasModule } = useAuth()
  // People who deliver (and are not using the shared plant laptop) get a link to their route.
  const canDeliver = !posToken && hasModule('delivery') && membership?.role !== 'station' &&
    (membership?.role === 'owner' || membership?.role === 'admin' || !!membership?.can_dispatch)
  const [cashDialog, setCashDialog] = useState<'close' | 'movement' | null>(null)
  const rate = useCurrentRate(tenantId)
  const products = useProducts(tenantId, false)

  const [cart, setCart] = useState<CartLine[]>([])
  const [step, setStep] = useState<'cart' | 'pay' | 'done'>('cart')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ note: Note; warning: boolean } | null>(null)
  // Same id on every retry of the same cart: the server never duplicates a sale.
  const saleId = useRef(crypto.randomUUID())

  const active = useMemo(() => (products.data ?? []).filter((p) => p.is_active), [products.data])
  const totalUsd = round2(cart.reduce((sum, l) => sum + round2(l.product.price_usd * l.qty), 0))
  const rateValue = rate.data?.rate_ves ?? 0

  const add = useCallback((product: Product, delta = 1) => {
    setCart((current) => {
      const existing = current.find((l) => l.product.id === product.id)
      if (!existing) return delta > 0 ? [...current, { product, qty: delta }] : current
      return current
        .map((l) => (l.product.id === product.id ? { ...l, qty: l.qty + delta } : l))
        .filter((l) => l.qty > 0)
    })
  }, [])

  const newSale = useCallback(() => {
    setCart([])
    setDone(null)
    setError(null)
    setStep('cart')
    saleId.current = crypto.randomUUID()
  }, [])

  // Keyboard: F1–F9 add products, Enter charges, Esc clears, +/- change the last line.
  useEffect(() => {
    if (step !== 'cart') return
    function onKey(e: KeyboardEvent) {
      const f = /^F([1-9])$/.exec(e.key)
      if (f) {
        e.preventDefault()
        const product = active.find((p) => p.shortcut === Number(f[1]))
        if (product) add(product)
        return
      }
      if (e.target instanceof HTMLInputElement) return
      if (e.key === 'Enter' && cart.length > 0) {
        e.preventDefault()
        setError(null)
        setStep('pay')
      } else if (e.key === 'Escape') {
        setCart([])
      } else if ((e.key === '+' || e.key === '-') && cart.length > 0) {
        add(cart[cart.length - 1].product, e.key === '+' ? 1 : -1)
      } else if (e.key === 'Delete' && cart.length > 0) {
        setCart((c) => c.slice(0, -1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, active, cart, add])

  async function charge(payment: PaymentResult) {
    setBusy(true)
    setError(null)
    const { data, error: rpcError } = await supabase.rpc('create_sale', {
      p_tenant_id: tenantId,
      p_sale_id: saleId.current,
      p_items: cart.map((l) => ({ product_id: l.product.id, qty: l.qty })),
      p_payments: payment.payments,
      p_change_usd: payment.changeUsd,
      p_change_ves: payment.changeVes,
      p_pos_token: posToken ?? undefined,
      p_customer_name: payment.customerName,
      p_customer_phone: payment.customerPhone,
      p_register_id: registerId ?? undefined,
    })

    if (rpcError) {
      setBusy(false)
      const offline = isNetworkError(rpcError)
      const message = offline
        ? 'Sin conexión: la venta NO se registró. Cuando vuelva el internet pulsa Confirmar otra vez; no se va a duplicar.'
        : toSpanishError(rpcError)
      if (/expiró|Ingresa tu PIN/.test(message)) onSessionExpired()
      // Someone closed the shift from another device: go back to "open shift".
      if (/turno de caja abierto/.test(message)) queryClient.invalidateQueries({ queryKey: ['shift', tenantId] })
      setError(message)
      return
    }

    const result = data as { sale_id: string; stock_warning: boolean }
    const { data: noteData, error: noteError } = await supabase.rpc('get_sale_note', { p_sale_id: result.sale_id })
    setBusy(false)
    if (noteError) {
      setError(toSpanishError(noteError))
      return
    }
    setDone({ note: noteSchema.parse(noteData), warning: result.stock_warning })
    setStep('done')
    queryClient.invalidateQueries({ queryKey: ['products', tenantId] })
  }

  const header = (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b bg-card px-4">
      <div className="flex min-w-0 items-center gap-3">
        <Logo name={companyName} />
        {shift && (
          <span className="hidden truncate text-xs text-muted-foreground md:inline">
            {registerName ? `${registerName} · ` : ''}Turno de {shift.opened_by.split(' ')[0]} desde {formatTime(shift.opened_at)}
          </span>
        )}
      </div>
      <div className="flex items-center gap-2">
        <span className="hidden text-sm text-muted-foreground sm:inline">{sellerName}</span>
        {!posToken && (membership?.role === 'owner' || membership?.role === 'admin') && (
          <Button variant="ghost" size="sm" asChild>
            <Link to="/panel"><LayoutDashboard aria-hidden /><span className="hidden sm:inline">Panel</span></Link>
          </Button>
        )}
        {!posToken && membership?.role === 'seller' && hasModule('quality') && (
          <Button variant="ghost" size="sm" asChild>
            <Link to="/calidad"><FlaskConical aria-hidden /><span className="hidden sm:inline">Calidad</span></Link>
          </Button>
        )}
        {canDeliver && (
          <Button variant="ghost" size="sm" asChild>
            <Link to="/reparto"><Truck aria-hidden /><span className="hidden sm:inline">Reparto</span></Link>
          </Button>
        )}
        {shift && step !== 'pay' && (
          <>
            <Button variant="ghost" size="sm" onClick={() => setCashDialog('movement')} title="Gasto, retiro o ingreso de caja">
              <ArrowLeftRight aria-hidden />
              <span className="hidden sm:inline">Movimiento</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => setCashDialog('close')}>
              <Vault aria-hidden />
              <span className="hidden sm:inline">Cerrar turno</span>
            </Button>
          </>
        )}
        {onLock ? (
          <Button variant="outline" size="sm" onClick={onLock}>
            <Lock aria-hidden />
            Cambiar vendedor
          </Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={onSignOut}>
            <LogOut aria-hidden />
            Salir
          </Button>
        )}
      </div>
    </header>
  )

  const cashDialogs = shift && (
    <>
      {cashDialog === 'close' && (
        <CloseShiftDialog
          shift={shift}
          posToken={posToken}
          onClose={() => setCashDialog(null)}
          onClosed={() => {
            setCashDialog(null)
            newSale()
            queryClient.invalidateQueries({ queryKey: ['shift', tenantId] })
          }}
        />
      )}
      {cashDialog === 'movement' && (
        <CashMovementDialog shiftId={shift.id} posToken={posToken} onClose={() => setCashDialog(null)} />
      )}
    </>
  )

  if (step === 'done' && done) {
    return (
      <div className="flex min-h-svh flex-col">
        {cashDialogs}
        {header}
        <NoteScreen note={done.note} warning={done.warning} onNewSale={newSale} />
      </div>
    )
  }

  const noRate = rate.isSuccess && !rate.data

  return (
    <div className="flex h-svh flex-col">
      {cashDialogs}
      {header}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Products */}
        <section className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4" aria-label="Productos">
          {noRate && (
            <div className="mb-3">
              <WarningBox>No hay tasa del día. El dueño debe cargarla en el panel antes de vender.</WarningBox>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {products.isPending &&
              Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className="h-24" />)}
            {active.map((p) => {
              const inCart = cart.find((l) => l.product.id === p.id)?.qty ?? 0
              const low = p.stock_mode === 'units' && p.stock_qty - inCart <= 0
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => add(p)}
                  disabled={noRate}
                  className={cn(
                    'relative flex h-24 flex-col justify-between rounded-lg border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-accent disabled:opacity-50',
                    inCart > 0 && 'border-primary/50 bg-accent',
                  )}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="text-sm leading-tight font-medium">{p.name}</span>
                    {p.shortcut && (
                      <kbd className="rounded border bg-background px-1 text-[11px] text-muted-foreground">
                        F{p.shortcut}
                      </kbd>
                    )}
                  </span>
                  <span className="flex items-end justify-between">
                    <span className="text-base font-semibold">{formatUsd(p.price_usd)}</span>
                    {p.stock_mode === 'units' && (
                      <span className={cn('text-xs', low ? 'text-warning' : 'text-muted-foreground')}>
                        {formatQty(p.stock_qty - inCart)} {p.unit_label}
                      </span>
                    )}
                  </span>
                  {inCart > 0 && (
                    <span className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full bg-primary text-xs text-primary-foreground">
                      {formatQty(inCart)}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </section>

        {/* Cart / payment */}
        <aside className="flex max-h-[55svh] shrink-0 flex-col border-t bg-background lg:max-h-none lg:w-[26rem] lg:border-t-0 lg:border-l">
          {step === 'pay' && rateValue > 0 ? (
            <PaymentPanel
              totalUsd={totalUsd}
              rate={rateValue}
              busy={busy}
              error={error}
              onConfirm={charge}
              onCancel={() => setStep('cart')}
            />
          ) : (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {cart.length === 0 ? (
                  <p className="p-6 text-center text-sm text-muted-foreground">
                    Toca un producto o usa F1–F9 para empezar.
                  </p>
                ) : (
                  <ul className="divide-y">
                    {cart.map((l) => (
                      <li key={l.product.id} className="flex items-center gap-2 px-4 py-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{l.product.name}</p>
                          <p className="text-xs text-muted-foreground">{formatUsd(l.product.price_usd)} c/u</p>
                        </div>
                        <Button variant="outline" size="icon-sm" aria-label="Uno menos" onClick={() => add(l.product, -1)}>
                          <Minus />
                        </Button>
                        <span className="w-8 text-center">{formatQty(l.qty)}</span>
                        <Button variant="outline" size="icon-sm" aria-label="Uno más" onClick={() => add(l.product, 1)}>
                          <Plus />
                        </Button>
                        <span className="w-16 text-right text-sm">{formatUsd(round2(l.product.price_usd * l.qty))}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-3 border-t bg-card p-4">
                <div className="flex items-baseline justify-between">
                  <span className="text-sm text-muted-foreground">Total</span>
                  <span className="text-3xl font-semibold" aria-live="polite">
                    {formatUsd(totalUsd)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-muted-foreground">
                    {rate.data ? `Tasa ${formatRate(rate.data.rate_ves)}` : 'Sin tasa'}
                  </span>
                  <span className="tabular-nums">{rate.data ? formatVes(round2(totalUsd * rate.data.rate_ves)) : '—'}</span>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="pos"
                    className="h-14"
                    disabled={cart.length === 0}
                    onClick={() => setCart([])}
                    aria-label="Vaciar"
                  >
                    <Trash2 />
                  </Button>
                  <Button
                    size="pos"
                    className="h-14 flex-1"
                    disabled={cart.length === 0 || !rate.data}
                    onClick={() => {
                      setError(null)
                      setStep('pay')
                    }}
                  >
                    Cobrar
                    <kbd className="text-xs opacity-70">Enter</kbd>
                  </Button>
                </div>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  )
}
