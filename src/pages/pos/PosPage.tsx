import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeftRight, CircleDot, Droplets, FlaskConical, LayoutDashboard, Lock, LogOut, Minus, Package, Plus, ShoppingCart, Snowflake, Trash2, Truck, Vault, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '@/auth/context'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { InstallAppButton } from '@/components/InstallAppButton'
import { Logo } from '@/components/Logo'
import { WarningBox } from '@/components/Field'
import { submitOnlineSale, type SaleRequest, type ConfirmedSale, type SaleNote } from './onlineSale'
import { formatQty, formatRate, formatTime, formatUsd, formatVes, round2 } from '@/lib/format'
import type { Product } from '@/lib/queries'
import type { usePosBootstrap } from './posBootstrap'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { PRICE_MODES, productPrice, type PriceMode } from '@/lib/plantOperations'
import { Select } from '@/components/Field'
import { Input } from '@/components/ui/input'
import { useZonesSlots } from '@/lib/deliveryOptions'
import { isValidVePhone, sanitizeVePhone } from '@/lib/validation'
import { PinLock, type PosSession } from './PinLock'
import type { PaymentResult } from './PaymentPanel'
import { NoteScreen } from './NoteScreen'
import { CashMovementDialog, CloseShiftDialog, OpenShiftScreen, useRegisterPreference, type Shift } from './ShiftControls'

const loadPaymentPanel = () => import('./PaymentPanel')
const PaymentPanel = lazy(() => loadPaymentPanel().then(({ PaymentPanel }) => ({ default: PaymentPanel })))

const EMPTY_PRODUCTS: Product[] = []

type CartLine = { product: Product; qty: number; mode: PriceMode; dispatch: boolean }
type SaleRecovery = {
  sellerId: string
  request: SaleRequest
  confirmed: ConfirmedSale | null
  shiftId: string | null
}

/** Icon for a product tile, guessed from its name (refills, ice, caps, the rest). */
function productIcon(name: string): LucideIcon {
  const n = name.toLowerCase()
  if (/hielo/.test(n)) return Snowflake
  if (/tapa|precinto/.test(n)) return CircleDot
  if (/recarga|botell|garraf|agua|\d+\s?l\b/.test(n)) return Droplets
  return Package
}

const IDLE_LOCK_MS = 3 * 60_000

export function PosPage({ bootstrap }: { bootstrap: ReturnType<typeof usePosBootstrap> }) {
  const { membership, user, signOut, hasModule } = useAuth()
  const tenantId = membership!.tenant_id
  const isStation = membership!.role === 'station'

  // PIN session lives only in memory: closing the tab locks the POS.
  const [session, setSession] = useState<PosSession | null>(null)
  const [recovery, setRecovery] = useState<SaleRecovery | null>(null)

  const [revoking, setRevoking] = useState(false)
  const [lockError, setLockError] = useState<string | null>(null)
  const pendingToken = useRef<string | null>(null)
  const locking = useRef(false)

  const revoke = useCallback(async (token: string | null) => {
    if (locking.current) return false
    if (token) pendingToken.current = token
    if (!pendingToken.current) return true

    locking.current = true
    setRevoking(true)
    try {
      const { error } = await supabase
        .rpc('pos_lock', { p_pos_token: pendingToken.current })
        .abortSignal(AbortSignal.timeout(10_000))
      if (error) throw error
      pendingToken.current = null
      setLockError(null)
      return true
    } catch (error) {
      setLockError(toSpanishError(error))
      return false
    } finally {
      locking.current = false
      setRevoking(false)
    }
  }, [])

  const lock = useCallback(() => {
    setSession(null)
    void revoke(session?.token ?? null)
  }, [session, revoke])

  const closeStation = useCallback(async () => {
    if (recovery && !window.confirm(`Revisa la venta ${recovery.request.p_sale_id} en el historial antes de volver a cobrar. ¿Salir de la estación?`)) return
    setSession(null)
    if (await revoke(session?.token ?? null)) await signOut()
  }, [session, revoke, signOut, recovery])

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
  const registers = cashOn ? bootstrap.data?.registers ?? [] : []
  const { register, choose } = useRegisterPreference(registers)
  const shift = register?.shift ?? null

  if (isStation && !session) {
    return (
      <PinLock
        tenantId={tenantId}
        companyName={membership!.tenant_name}
        onUnlock={setSession}
        onSignOut={closeStation}
        revoking={revoking}
        lockError={lockError}
        onRetryLock={lock}
      />
    )
  }

  const sellerName = session?.sellerName ?? user?.full_name ?? ''
  const sellerId = session?.sellerId ?? user!.user_id
  const posToken = session?.token ?? null

  if (recovery && recovery.sellerId !== sellerId) {
    return (
      <div className="mx-auto flex min-h-svh max-w-sm flex-col justify-center gap-4 p-6">
        <WarningBox>El vendedor anterior debe verificar su cobro antes de continuar en esta estación.</WarningBox>
        <Button onClick={lock}>Cambiar vendedor</Button>
      </div>
    )
  }

  if (cashOn && !recovery) {
    if (bootstrap.isPending) {
      return (
        <div className="flex min-h-svh items-center justify-center" aria-busy="true">
          <Skeleton className="h-48 w-full max-w-sm" />
        </div>
      )
    }
    if (bootstrap.error) {
      return (
        <div className="mx-auto flex min-h-svh max-w-sm flex-col justify-center gap-4 p-6">
          <WarningBox>{toSpanishError(bootstrap.error)}</WarningBox>
          <Button onClick={() => void bootstrap.refetch()}>Reintentar</Button>
          <Button variant="ghost" onClick={isStation ? lock : closeStation}>{isStation ? 'Bloquear' : 'Salir'}</Button>
        </div>
      )
    }
    if (!register) {
      const canConfigure = membership!.role === 'owner' || membership!.role === 'admin'
      return (
        <div className="flex min-h-svh flex-col">
          <header className="border-b bg-card safe-top">
            <div className="flex h-14 items-center justify-between px-5">
              <Logo name={membership!.tenant_name} />
              <div className="flex items-center gap-2">
                <InstallAppButton variant="ghost" size="sm" label="Instalar" />
                {canConfigure && (
                  <>
                    <Button variant="ghost" size="sm" asChild>
                      <Link to="/panel">
                        <LayoutDashboard aria-hidden /> Panel
                      </Link>
                    </Button>
                    <Button variant="outline" size="sm" asChild>
                      <Link to="/panel/caja">Ir a Caja</Link>
                    </Button>
                  </>
                )}
                <Button variant="ghost" size="sm" onClick={closeStation}>
                  <LogOut aria-hidden /> Salir
                </Button>
              </div>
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
    if (!shift) {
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
          onSignOut={closeStation}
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
      shift={shift}
      bootstrap={bootstrap}
      onLock={isStation ? lock : undefined}
      onSignOut={closeStation}
      onSessionExpired={lock}
      sellerId={sellerId}
      recovery={recovery}
      setRecovery={setRecovery}
      canRetryCharge={!cashOn || (!!shift && !bootstrap.error && shift.id === recovery?.shiftId)}
    />
  )
}

function TariffSelector({ label, mode, onChange, compact = false }: {
  label: string
  mode: PriceMode
  onChange: (mode: PriceMode) => void
  compact?: boolean
}) {
  return (
    <div role="group" aria-label={label} className={cn(
      'grid grid-cols-3 gap-1 rounded-xl border bg-muted/40 p-1',
      compact && 'flex w-fit max-w-full flex-wrap rounded-lg p-0.5',
    )}>
      {(Object.entries(PRICE_MODES) as [PriceMode, string][]).map(([value, title]) => (
        <Button key={value} type="button" variant={mode === value && !compact ? 'default' : 'ghost'}
          aria-pressed={mode === value}
          className={cn(
            'h-11 rounded-lg px-2 text-sm',
            compact && 'h-9 rounded-md border border-transparent px-2.5 text-xs text-muted-foreground',
            compact && mode === value && 'border-primary/40 bg-primary/15 font-bold text-primary-text hover:bg-primary/20',
          )}
          onClick={() => onChange(value)}>
          {title}
        </Button>
      ))}
    </div>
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
  bootstrap,
  onLock,
  onSignOut,
  onSessionExpired,
  sellerId,
  recovery,
  setRecovery,
  canRetryCharge,
}: {
  tenantId: string
  companyName: string
  sellerName: string
  posToken: string | null
  registerId: string | null
  registerName: string | null
  shift: Shift | null
  bootstrap: ReturnType<typeof usePosBootstrap>
  onLock?: () => void
  onSignOut: () => void
  onSessionExpired: () => void
  sellerId: string
  recovery: SaleRecovery | null
  setRecovery: (value: SaleRecovery | null) => void
  canRetryCharge: boolean
}) {
  const queryClient = useQueryClient()
  const { membership, hasModule } = useAuth()
  // People who deliver (and are not using the shared plant laptop) get a link to their route.
  const canDeliver = !posToken && hasModule('delivery') && membership?.role !== 'station' &&
    (membership?.role === 'owner' || membership?.role === 'admin' || !!membership?.can_dispatch)
  const [cashDialog, setCashDialog] = useState<'close' | 'movement' | null>(null)
  const [cart, setCart] = useState<CartLine[]>([])
  const hasItems = cart.length > 0
  useEffect(() => {
    if (hasItems) void loadPaymentPanel().catch(() => undefined)
  }, [hasItems])
  const [priceMode, setPriceMode] = useState<PriceMode>('plant')
  const [dispatchAddress, setDispatchAddress] = useState('')
  const [dispatchPhone, setDispatchPhone] = useState('')
  const [dispatchName, setDispatchName] = useState('')
  const [dispatchZone, setDispatchZone] = useState('')
  const [dispatchSlot, setDispatchSlot] = useState('')
  const deliveryEnabled = hasModule('delivery')
  const needsDispatch = cart.some((line) => line.dispatch)
  const options = useZonesSlots(tenantId, deliveryEnabled && needsDispatch)
  const slots = options.data?.slots.filter((slot) => slot.is_active) ?? []
  const effectiveSlot = slots.length === 1 ? slots[0].id : dispatchSlot
  const dispatchReady = !needsDispatch || (!!options.data && dispatchAddress.trim().length >= 5
    && dispatchName.trim().length >= 2 && isValidVePhone(dispatchPhone) && (!slots.length || !!effectiveSlot))
  const [step, setStep] = useState<'cart' | 'pay' | 'done'>(recovery ? 'pay' : 'cart')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<SaleNote | null>(null)
  const attempt = recovery?.request
  const confirmed = recovery?.confirmed ?? null
  const submitting = useRef(false)

  const effectiveRate = bootstrap.data?.rate ?? null
  const active = bootstrap.data?.products ?? EMPTY_PRODUCTS
  const catalogError = bootstrap.error
  const totalUsd = round2(cart.reduce((sum, l) => sum + round2(productPrice(l.product, l.mode) * l.qty), 0))
  const rateValue = effectiveRate?.rate_ves ?? 0

  useEffect(() => {
    if (step !== 'pay' || (!busy && !attempt)) return
    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', warnBeforeLeaving)
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving)
  }, [step, busy, attempt])

  const add = useCallback((product: Product, delta = 1) => {
    setCart((current) => {
      const existing = current.find((l) => l.product.id === product.id)
      if (!existing) return delta > 0 ? [...current, {
        product, qty: delta, mode: priceMode, dispatch: deliveryEnabled && priceMode === 'delivery',
      }] : current
      return current
        .map((l) => (l.product.id === product.id ? { ...l, qty: l.qty + delta } : l))
        .filter((l) => l.qty > 0)
    })
  }, [deliveryEnabled, priceMode])

  const newSale = useCallback(() => {
    setCart([])
    setPriceMode('plant')
    setDispatchAddress('')
    setDispatchPhone('')
    setDispatchName('')
    setDispatchZone('')
    setDispatchSlot('')
    setDone(null)
    setError(null)
    setStep('cart')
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
      if (e.key === 'Enter' && cart.length > 0 && effectiveRate && !catalogError && dispatchReady) {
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
  }, [step, active, cart, add, effectiveRate, catalogError, dispatchReady])

  async function charge(request: SaleRequest) {
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    setError(null)
    try {
      const outcome = await submitOnlineSale(request, confirmed)
      if (outcome.kind === 'completed') {
        setRecovery(null)
        setDone(outcome.receipt)
        setStep('done')
        queryClient.invalidateQueries({ queryKey: ['products', tenantId] })
        queryClient.invalidateQueries({ queryKey: ['pos-bootstrap', tenantId] })
        for (const key of ['orders', 'orders-list', 'dispatch-orders']) {
          queryClient.invalidateQueries({ queryKey: [key, tenantId] })
        }
      } else if (outcome.kind === 'receipt-unavailable') {
        setRecovery({ sellerId, request, confirmed: outcome.sale, shiftId: recovery?.shiftId ?? shift?.id ?? null })
        setError('Venta registrada. Reintenta para cargar la nota del servidor.')
      } else if (outcome.kind === 'unconfirmed' || attempt) {
        setRecovery({ sellerId, request, confirmed: null, shiftId: recovery?.shiftId ?? shift?.id ?? null })
        setError(outcome.kind === 'rejected'
          ? `No se pudo confirmar la venta. ${toSpanishError(outcome.error)} Pide al administrador que revise el historial antes de volver a cobrar.`
          : 'No se pudo confirmar la venta. Reintenta esta misma operación sin volver a cobrar.')
      } else {
        const message = toSpanishError(outcome.error)
        if (/expiró|Ingresa tu PIN/.test(message)) onSessionExpired()
        if (/turno de caja abierto/.test(message)) void bootstrap.refetch()
        setError(message)
      }
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  function confirmPayment(payment: PaymentResult) {
    if (attempt || catalogError || !dispatchReady) return
    void charge({
      p_tenant_id: tenantId,
      p_sale_id: crypto.randomUUID(),
      p_items: cart.map((l, index) => ({
        product_id: l.product.id, qty: l.qty, price_mode: l.mode,
        fulfillment: l.dispatch ? 'delivery' : 'pickup',
        ...(index === 0 && needsDispatch ? { dispatch_details: {
          address: dispatchAddress.trim(), zone_id: dispatchZone, slot_id: effectiveSlot,
        } } : {}),
      })),
      p_payments: payment.payments,
      p_change_usd: payment.changeUsd,
      p_change_ves: payment.changeVes,
      p_pos_token: posToken ?? undefined,
      p_customer_name: needsDispatch ? dispatchName.trim() : payment.customerName,
      p_customer_phone: needsDispatch ? dispatchPhone : payment.customerPhone,
      p_register_id: registerId ?? undefined,
    })
  }

  const header = (
    <header className="shrink-0 border-b bg-card safe-top">
      <div className="flex h-14 items-center justify-between gap-3 px-5">
        <div className="flex min-w-0 items-center gap-3">
          <Logo name={companyName} />
          {shift && (
            <span className="hidden truncate text-xs text-muted-foreground md:inline">
              {registerName ? `${registerName} · ` : ''}Turno de {shift.opened_by.split(' ')[0]} desde {formatTime(shift.opened_at)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <InstallAppButton variant="ghost" size="sm" label="Instalar" className="hidden md:inline-flex" />
          <span className="hidden text-sm text-muted-foreground sm:inline">{sellerName}</span>
          {!(step === 'pay' && (busy || attempt)) && !posToken && (membership?.role === 'owner' || membership?.role === 'admin') && (
            <Button variant="ghost" size="sm" asChild>
              <Link to="/panel"><LayoutDashboard aria-hidden /><span className="hidden sm:inline">Panel</span></Link>
            </Button>
          )}
          {!(step === 'pay' && (busy || attempt)) && !posToken && membership?.role === 'seller' && hasModule('quality') && (
            <Button variant="ghost" size="sm" asChild>
              <Link to="/calidad"><FlaskConical aria-hidden /><span className="hidden sm:inline">Calidad</span></Link>
            </Button>
          )}
          {!(step === 'pay' && (busy || attempt)) && canDeliver && (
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
              <Button variant="outline" size="sm" aria-label="Cerrar turno" onClick={() => setCashDialog('close')}>
                <Vault aria-hidden />
                <span className="hidden sm:inline">Cerrar turno</span>
              </Button>
            </>
          )}
          {onLock ? (
            <Button variant="outline" size="sm" onClick={onLock} disabled={busy}>
              <Lock aria-hidden />
              Cambiar vendedor
            </Button>
          ) : (
            <Button variant="ghost" size="sm" onClick={onSignOut} disabled={busy}>
              <LogOut aria-hidden />
              Salir
            </Button>
          )}
        </div>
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
            queryClient.invalidateQueries({ queryKey: ['pos-bootstrap', tenantId] })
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

  const noRate = !effectiveRate && bootstrap.isSuccess

  return (
    <div className="flex h-svh flex-col">
      {cashDialogs}
      {header}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Products */}
        <section className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4" aria-label="Productos">
          {step === 'cart' && (
            <div className="mb-3 max-w-sm">
              <p className="mb-1.5 text-xs font-semibold text-muted-foreground">Tarifa para productos nuevos</p>
              <TariffSelector label="Precio para nuevos productos" mode={priceMode} onChange={setPriceMode} />
            </div>
          )}
          {catalogError && (
            <div className="mb-3 space-y-2">
              <WarningBox>{toSpanishError(catalogError)}</WarningBox>
              <Button variant="outline" onClick={() => void bootstrap.refetch()}>Reintentar consulta</Button>
            </div>
          )}
          {noRate && (
            <div className="mb-3">
              <WarningBox>No hay tasa del día. El dueño debe cargarla en el panel antes de vender.</WarningBox>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 2xl:grid-cols-4">
            {bootstrap.isPending &&
              Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className="h-32" />)}
            {active.map((p) => {
              const inCart = cart.find((l) => l.product.id === p.id)?.qty ?? 0
              const low = p.stock_mode === 'units' && p.stock_qty - inCart <= 0
              const Icon = productIcon(p.name)
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => add(p)}
                  disabled={noRate}
                  className={cn(
                    'relative flex h-32 flex-col justify-between rounded-2xl lg:h-40 border bg-card p-4 text-left transition-[transform,border-color,background-color] hover:border-primary/50 hover:bg-secondary/60 active:scale-[0.98] disabled:opacity-50',
                    inCart > 0 && 'border-primary bg-primary/10',
                  )}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', inCart > 0 ? 'bg-primary text-primary-foreground' : 'bg-secondary text-primary-text')}>
                        <Icon className="size-[18px]" strokeWidth={1.9} aria-hidden />
                      </span>
                      <span className="text-[15px] leading-tight font-semibold">{p.name}</span>
                    </span>
                    {p.shortcut && (
                      <kbd className="rounded border bg-background px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
                        F{p.shortcut}
                      </kbd>
                    )}
                  </span>
                  <span className="flex items-end justify-between">
                    <span className="font-display text-2xl font-extrabold tracking-tight tabular-nums">{formatUsd(productPrice(p, priceMode))}</span>
                    {p.stock_mode === 'units' && (
                      <span className={cn('font-mono text-xs tabular-nums', low ? 'text-warning' : 'text-muted-foreground')}>
                        {formatQty(p.stock_qty - inCart)} {p.unit_label}
                      </span>
                    )}
                  </span>
                  {inCart > 0 && (
                    <span className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full bg-primary font-mono text-xs font-bold text-primary-foreground tabular-nums">
                      {formatQty(inCart)}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </section>

        {/* Cart / payment */}
        <aside className="flex max-h-[55svh] shrink-0 flex-col border-t bg-background lg:max-h-none lg:w-[28rem] lg:border-t-0 lg:border-l">
          {step === 'pay' && attempt ? (
            <div className="space-y-3 p-4" aria-live="polite">
              <p>{busy ? 'Consultando al servidor…' : error ?? 'Verifica el cobro anterior sin volver a cobrar.'}</p>
              <p className="break-all text-sm text-muted-foreground">ID de venta {attempt.p_sale_id}</p>
              {!confirmed && !canRetryCharge && (
                <WarningBox>El turno original ya no está disponible. Revisa el historial con el administrador antes de volver a cobrar.</WarningBox>
              )}
              <Button disabled={busy || (!confirmed && !canRetryCharge)} onClick={() => void charge({ ...attempt, p_pos_token: posToken ?? undefined })}>
                Reintentar
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => {
                if (!window.confirm('¿Ya verificaste esta operación en el historial con el administrador?')) return
                setRecovery(null)
                newSale()
              }}>
                Cerrar verificación
              </Button>
            </div>
          ) : step === 'pay' && rateValue > 0 ? (
            <Suspense fallback={<Skeleton className="m-4 h-32" />}>
              <PaymentPanel
                totalUsd={totalUsd}
                rate={rateValue}
                busy={busy || !!catalogError}
                error={error ?? (catalogError ? toSpanishError(catalogError) : null)}
                onConfirm={confirmPayment}
                onCancel={() => { if (!submitting.current) setStep('cart') }}
              />
            </Suspense>
          ) : (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {cart.length === 0 ? (
                  <div className="flex h-full min-h-36 flex-col items-center justify-center gap-2 p-6 text-center">
                    <span className="flex size-10 items-center justify-center rounded-xl border bg-card text-muted-foreground">
                      <ShoppingCart className="size-4" aria-hidden />
                    </span>
                    <p className="text-sm font-medium text-muted-foreground">
                      Toca un producto o usa <kbd className="rounded border bg-card px-1 font-mono text-xs">F1–F9</kbd> para empezar.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y">
                    {cart.map((l) => (
                      <li key={l.product.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2.5 gap-y-2 px-4 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-[15px] font-semibold">{l.product.name}</p>
                          <p className="font-mono text-xs text-muted-foreground tabular-nums">{formatUsd(productPrice(l.product, l.mode))} c/u</p>
                        </div>
                        <div className="flex items-center rounded-xl border bg-card">
                          <button type="button" aria-label="Uno menos" onClick={() => add(l.product, -1)} className="flex size-11 items-center justify-center rounded-l-xl text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
                            <Minus className="size-4" />
                          </button>
                          <span className="w-9 text-center font-mono text-base font-bold tabular-nums">{formatQty(l.qty)}</span>
                          <button type="button" aria-label="Uno más" onClick={() => add(l.product, 1)} className="flex size-11 items-center justify-center rounded-r-xl text-primary-text transition-colors hover:bg-secondary">
                            <Plus className="size-4" />
                          </button>
                        </div>
                        <span className="w-16 text-right font-mono text-sm font-bold tabular-nums">{formatUsd(round2(productPrice(l.product, l.mode) * l.qty))}</span>
                        <div className="col-span-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                          <TariffSelector compact label={`Tarifa de ${l.product.name}`} mode={l.mode}
                            onChange={(mode) => setCart((lines) => lines.map((line) =>
                              line.product.id === l.product.id ? { ...line, mode } : line))} />
                          {deliveryEnabled && <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-transparent px-2 text-xs font-medium text-muted-foreground hover:text-foreground has-checked:border-primary/25 has-checked:bg-primary/10 has-checked:text-primary-text">
                            <input type="checkbox" className="size-3.5 accent-primary" checked={l.dispatch} onChange={(e) => {
                              const dispatch = e.target.checked
                              setCart((lines) => lines.map((line) => line.product.id === l.product.id
                                ? { ...line, dispatch, mode: line.mode === 'wholesale' ? 'wholesale' : dispatch ? 'delivery' : 'plant' }
                                : line))
                            }} />
                            <Truck className="size-3.5" aria-hidden />
                            Despachar<span className="sr-only"> {l.product.name}</span>
                          </label>}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-3 border-t bg-card p-4">
                {needsDispatch && <div className="grid grid-cols-2 gap-2">
                  <Input aria-label="Cliente del despacho" placeholder="Nombre del cliente" maxLength={80} value={dispatchName} onChange={(e) => setDispatchName(e.target.value)} />
                  <Input aria-label="Celular del despacho" placeholder="Celular" type="tel" value={dispatchPhone} onChange={(e) => setDispatchPhone(sanitizeVePhone(e.target.value))} />
                  <Input aria-label="Dirección del despacho" placeholder="Dirección" maxLength={300} className="col-span-2" value={dispatchAddress} onChange={(e) => setDispatchAddress(e.target.value)} />
                  <Select aria-label="Zona del despacho" value={dispatchZone} onChange={(e) => setDispatchZone(e.target.value)}>
                    <option value="">Zona (opcional)</option>
                    {options.data?.zones.filter((zone) => zone.is_active).map((zone) => <option key={zone.id} value={zone.id}>{zone.name}</option>)}
                  </Select>
                  {slots.length > 1 && <Select aria-label="Turno del despacho" value={dispatchSlot} onChange={(e) => setDispatchSlot(e.target.value)}>
                    <option value="">Turno de entrega</option>
                    {slots.map((slot) => <option key={slot.id} value={slot.id}>{slot.name}</option>)}
                  </Select>}
                  {options.isError && <WarningBox>No se pudieron cargar las zonas y turnos de despacho.</WarningBox>}
                </div>}
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Total</span>
                  <span className="font-display text-3xl font-extrabold tracking-tight tabular-nums" aria-live="polite">
                    {formatUsd(totalUsd)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between text-sm">
                  <span className="text-muted-foreground">
                    {effectiveRate ? `Tasa ${formatRate(effectiveRate.rate_ves)}` : 'Sin tasa'}
                  </span>
                  <span className="font-mono font-medium tabular-nums">{effectiveRate ? formatVes(round2(totalUsd * effectiveRate.rate_ves)) : '—'}</span>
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
                    disabled={cart.length === 0 || !effectiveRate || !!catalogError || !dispatchReady}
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
