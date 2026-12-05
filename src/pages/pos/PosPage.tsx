import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeftRight, CircleDot, CloudOff, Droplets, FlaskConical, LayoutDashboard, Lock, LogOut, Minus, Package, Plus, RefreshCw, ShoppingCart, Snowflake, Trash2, Truck, Vault, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '@/auth/context'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { InstallAppButton } from '@/components/InstallAppButton'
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
import { isFailed, readPosSnapshot, savePosSnapshot } from './offlinePos'
import { OfflineQueueDialog } from './OfflineQueueDialog'
import { forgetPins } from './pinCache'
import { useOfflineQueue, type OfflineQueue } from './useOfflineQueue'
import { CashMovementDialog, CloseShiftDialog, OpenShiftScreen, useRegister, useShift, type Shift } from './ShiftControls'

type CartLine = { product: Product; qty: number }

/** Icon for a product tile, guessed from its name (refills, ice, caps, the rest). */
function productIcon(name: string): LucideIcon {
  const n = name.toLowerCase()
  if (/hielo/.test(n)) return Snowflake
  if (/tapa|precinto/.test(n)) return CircleDot
  if (/recarga|botell|garraf|agua|\d+\s?l\b/.test(n)) return Droplets
  return Package
}

const IDLE_LOCK_MS = 3 * 60_000

export function PosPage() {
  const { membership, user, signOut, hasModule } = useAuth()
  const tenantId = membership!.tenant_id
  const isStation = membership!.role === 'station'

  // PIN session lives only in memory: closing the tab locks the POS.
  const [session, setSession] = useState<PosSession | null>(null)

  // Sales made without internet: delivered from here, even behind the PIN screen.
  const offline = useOfflineQueue(tenantId)

  // Locking only hides the session. It stays valid on the server until it
  // expires, so the same seller can unlock again without internet and the
  // sales made before the lock are still accepted.
  const lock = useCallback(() => setSession(null), [])

  const closeStation = useCallback(async () => {
    if (
      offline.queue.length > 0 &&
      !window.confirm(
        `Hay ${offline.queue.length} ${offline.queue.length === 1 ? 'venta' : 'ventas'} sin enviar en este equipo. ` +
          'Se enviarán cuando vuelvas a entrar con esta misma cuenta. ¿Salir de todos modos?',
      )
    ) {
      return
    }
    const tokens = forgetPins(tenantId)
    await Promise.allSettled(tokens.map((t) => supabase.rpc('pos_lock', { p_pos_token: t })))
    await signOut()
  }, [offline.queue.length, tenantId, signOut])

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
      <PinLock tenantId={tenantId} companyName={membership!.tenant_name} onUnlock={setSession} onSignOut={closeStation} />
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
      shift={cashOn ? shift.data ?? null : null}
      onLock={isStation ? lock : undefined}
      onSignOut={closeStation}
      onSessionExpired={() => setSession(null)}
      offline={offline}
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
  offline,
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
  offline: OfflineQueue
}) {
  const queryClient = useQueryClient()
  const [queueOpen, setQueueOpen] = useState(false)
  const { membership, hasModule } = useAuth()
  // People who deliver (and are not using the shared plant laptop) get a link to their route.
  const canDeliver = !posToken && hasModule('delivery') && membership?.role !== 'station' &&
    (membership?.role === 'owner' || membership?.role === 'admin' || !!membership?.can_dispatch)
  const [cashDialog, setCashDialog] = useState<'close' | 'movement' | null>(null)
  const rate = useCurrentRate(tenantId)
  const products = useProducts(tenantId, false)
  const snapshot = useMemo(() => readPosSnapshot(tenantId), [tenantId])

  useEffect(() => {
    if (products.data) savePosSnapshot(tenantId, { products: products.data })
  }, [tenantId, products.data])

  useEffect(() => {
    if (rate.data !== undefined) savePosSnapshot(tenantId, { rate: rate.data })
  }, [tenantId, rate.data])

  const [cart, setCart] = useState<CartLine[]>([])
  const [step, setStep] = useState<'cart' | 'pay' | 'done'>('cart')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<{ note: Note; warning: boolean; offline?: boolean } | null>(null)
  // Same id on every retry of the same cart: the server never duplicates a sale.
  const saleId = useRef(crypto.randomUUID())

  const effectiveProducts = products.data ?? snapshot?.products ?? []
  const effectiveRate = rate.data ?? snapshot?.rate ?? null

  const active = useMemo(() => effectiveProducts.filter((p) => p.is_active), [effectiveProducts])
  const totalUsd = round2(cart.reduce((sum, l) => sum + round2(l.product.price_usd * l.qty), 0))
  const rateValue = effectiveRate?.rate_ves ?? 0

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
    // A slow line must not freeze the counter: after 15 s the sale is kept on
    // this device. If the server did get it, sending it again changes nothing.
    const { data, error: rpcError } = await supabase
      .rpc('create_sale', {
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
      .abortSignal(AbortSignal.timeout(15_000))

    if (rpcError) {
      setBusy(false)
      if (isNetworkError(rpcError) && effectiveRate) {
        const totalVes = round2(totalUsd * effectiveRate.rate_ves)
        const nowIso = new Date().toISOString()
        const items = cart.map((l) => ({
          product_id: l.product.id,
          name: l.product.name,
          qty: l.qty,
          unit_price_usd: l.product.price_usd,
          line_total_usd: round2(l.product.price_usd * l.qty),
        }))
        const stored = offline.add({
          saleId: saleId.current,
          tenantId,
          createdAt: nowIso,
          sellerName,
          posToken,
          registerId,
          shiftId: shift?.id ?? null,
          rateVes: effectiveRate.rate_ves,
          rateDate: effectiveRate.rate_date,
          totalUsd,
          totalVes,
          items,
          payments: payment.payments,
          changeUsd: payment.changeUsd,
          changeVes: payment.changeVes,
          customerName: payment.customerName,
          customerPhone: payment.customerPhone,
        })
        if (!stored) {
          setError(
            'Sin internet y este equipo no pudo guardar la venta. No la entregues todavía: ' +
              'revisa la conexión o anótala a mano y avísale al dueño.',
          )
          return
        }
        const paidUsd = round2(
          payment.payments.reduce(
            (sum, p) => sum + (p.method === 'cash_usd' || p.method === 'usdt' ? p.amount : p.amount / effectiveRate.rate_ves),
            0,
          ),
        )
        const offlineNote: Note = {
          id: saleId.current,
          number: 0,
          status: 'completed',
          created_at: nowIso,
          timezone: 'America/Caracas',
          company: { name: companyName, legal_name: null, tax_id: null, phone: null, address: null },
          seller: sellerName || 'Vendedor',
          customer_name: payment.customerName ?? null,
          rate_ves: effectiveRate.rate_ves,
          rate_date: effectiveRate.rate_date,
          total_usd: totalUsd,
          total_ves: totalVes,
          paid_usd: paidUsd,
          change_usd: payment.changeUsd,
          change_ves: payment.changeVes,
          voided_at: null,
          items: items.map((i) => ({ name: i.name, qty: i.qty, unit_price_usd: i.unit_price_usd, line_total_usd: i.line_total_usd })),
          payments: payment.payments.map((p) => ({
            method: p.method,
            currency: p.method === 'cash_usd' || p.method === 'usdt' ? 'USD' : 'VES',
            amount: p.amount,
          })),
        }
        setDone({ note: offlineNote, warning: false, offline: true })
        setStep('done')
        return
      }
      const message = toSpanishError(rpcError)
      if (/expiró|Ingresa tu PIN/.test(message)) onSessionExpired()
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
          {offline.queue.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setQueueOpen(true)}
              title="Ventas guardadas en este equipo sin internet"
              className={cn(offline.failed > 0 && 'border-destructive/50 text-destructive')}
            >
              {offline.syncing ? (
                <RefreshCw className="animate-spin" aria-hidden />
              ) : offline.failed > 0 ? (
                <AlertTriangle aria-hidden />
              ) : (
                <CloudOff className="text-warning" aria-hidden />
              )}
              <span className="tabular-nums">
                {offline.failed > 0 ? `${offline.failed} con error` : `${offline.pending} sin enviar`}
              </span>
            </Button>
          )}
          <InstallAppButton variant="ghost" size="sm" label="Instalar" className="hidden md:inline-flex" />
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
              <Button variant="outline" size="sm" aria-label="Cerrar turno" onClick={() => setCashDialog('close')}>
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
      </div>
    </header>
  )

  const queueDialog = queueOpen && (
    <OfflineQueueDialog
      offline={offline}
      canDiscard={!posToken && (membership?.role === 'owner' || membership?.role === 'admin')}
      onClose={() => setQueueOpen(false)}
    />
  )

  const cashDialogs = shift && (
    <>
      {cashDialog === 'close' && (
        <CloseShiftDialog
          shift={shift}
          pendingSales={offline.queue.filter((s) => !isFailed(s) && (!s.shiftId || s.shiftId === shift.id)).length}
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
        {cashDialogs}{queueDialog}
        {header}
        {done.offline && (
          <div className="mx-auto mt-3 max-w-[22rem] px-4">
            <WarningBox>Venta guardada en este equipo sin internet. Se enviará sola apenas vuelva la conexión.</WarningBox>
          </div>
        )}
        <NoteScreen note={done.note} warning={done.warning} onNewSale={newSale} />
      </div>
    )
  }

  const noRate = !effectiveRate && rate.isSuccess

  return (
    <div className="flex h-svh flex-col">
      {cashDialogs}{queueDialog}
      {header}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Products */}
        <section className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4" aria-label="Productos">
          {noRate && (
            <div className="mb-3">
              <WarningBox>No hay tasa del día. El dueño debe cargarla en el panel antes de vender.</WarningBox>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 2xl:grid-cols-4">
            {products.isPending && effectiveProducts.length === 0 &&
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
                      <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', inCart > 0 ? 'bg-primary text-primary-foreground' : 'bg-secondary text-primary')}>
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
                    <span className="font-display text-2xl font-extrabold tracking-tight tabular-nums">{formatUsd(p.price_usd)}</span>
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
                      <li key={l.product.id} className="flex items-center gap-2.5 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-semibold">{l.product.name}</p>
                          <p className="font-mono text-xs text-muted-foreground tabular-nums">{formatUsd(l.product.price_usd)} c/u</p>
                        </div>
                        <div className="flex items-center rounded-xl border bg-card">
                          <button type="button" aria-label="Uno menos" onClick={() => add(l.product, -1)} className="flex size-11 items-center justify-center rounded-l-xl text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground">
                            <Minus className="size-4" />
                          </button>
                          <span className="w-9 text-center font-mono text-base font-bold tabular-nums">{formatQty(l.qty)}</span>
                          <button type="button" aria-label="Uno más" onClick={() => add(l.product, 1)} className="flex size-11 items-center justify-center rounded-r-xl text-primary transition-colors hover:bg-secondary">
                            <Plus className="size-4" />
                          </button>
                        </div>
                        <span className="w-16 text-right font-mono text-sm font-bold tabular-nums">{formatUsd(round2(l.product.price_usd * l.qty))}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-3 border-t bg-card p-4">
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
                    disabled={cart.length === 0 || !effectiveRate}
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
