import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Building2, CheckCircle2, Database, Download, ExternalLink, HardDrive, KeyRound, Loader2, LogOut,
  Plus, RefreshCw, RotateCcw, Search, ShieldCheck, Trash2, UserMinus, UserPlus,
} from 'lucide-react'
import { ROLE_LABELS, type Role } from '@/auth/context'
import { ErrorText, Field, Select } from '@/components/Field'
import { LlenappWordmark } from '@/components/Logo'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { downloadCsv } from '@/lib/csv'
import { formatDate, formatRate, formatUsd } from '@/lib/format'
import { cn } from '@/lib/utils'
import { callControl, createControlSession, type ControlCredentials } from './api'
import { ControlAudit } from './ControlAudit'
import { ControlWizard } from './ControlWizard'

type ControlTenant = {
  id: string
  name: string
  slug: string
  is_active: boolean
  created_at: string
  legal_name: string | null
  tax_id: string | null
  phone: string | null
  license: {
    status: 'active' | 'warning' | 'suspended'
    message: string | null
    due: string | null
    updated_at: string | null
  }
  modules: string[]
  members: number
  owner: { name: string; email: string } | null
  sales_30d: number
  usd_30d: number
  orders_30d: number
  customers: number
  last_sale_at: string | null
  last_login_at: string | null
}

type ModuleDef = { code: string; name: string; tier: string }
type OverviewData = { tenants: ControlTenant[]; modules: ModuleDef[] }

type TenantStats = {
  days: { date: string; sales: number; usd: number; orders: number }[]
  products: number
  tanks: number
  customers: number
  open_orders: number
}

type DbHealth = {
  postgres_version: string
  checked_at: string
  db_size_bytes: number
  db_size_pretty: string
  counts: Record<string, number>
  migrations: { version: string; name: string }[]
  latest_bcv: { rate_date: string; rate_ves: number } | null
}

type MemberRow = {
  user_id: string
  role: string
  can_dispatch: boolean
  is_active: boolean
  full_name: string
  email: string | null
  last_sign_in_at: string | null
}

const PRO_MODULES = ['web_orders', 'delivery', 'customers', 'quality']

function computeHealth(t: ControlTenant): { score: number; label: string; dotClass: string; badgeVariant: 'success' | 'warning' | 'destructive' } {
  let score = 20
  if (t.license.status === 'active') score += 30
  else if (t.license.status === 'warning') score += 15
  if (t.sales_30d > 0) score += 20
  if (t.last_sale_at) {
    const daysSince = (Date.now() - new Date(t.last_sale_at).getTime()) / 86_400_000
    if (daysSince <= 7) score += 20
    else if (daysSince <= 21) score += 10
  }
  if (t.members >= 2) score += 10
  const clamped = Math.min(100, Math.max(0, score))
  if (clamped >= 75) return { score: clamped, label: 'Saludable', dotClass: 'bg-success', badgeVariant: 'success' }
  if (clamped >= 50) return { score: clamped, label: 'Atención', dotClass: 'bg-warning', badgeVariant: 'warning' }
  return { score: clamped, label: 'Riesgo', dotClass: 'bg-destructive', badgeVariant: 'destructive' }
}

const LICENSE_BADGE: Record<ControlTenant['license']['status'], { label: string; variant: 'success' | 'warning' | 'destructive' }> = {
  active: { label: 'Activa', variant: 'success' },
  warning: { label: 'Por vencer', variant: 'warning' },
  suspended: { label: 'Suspendida', variant: 'destructive' },
}

const TABLE_LABELS: Record<string, string> = {
  tenants: 'Empresas registradas',
  members: 'Cuentas de personal',
  products: 'Productos y recetas',
  tanks: 'Tanques de agua',
  customers: 'Clientes finales',
  sales: 'Ventas históricas (POS)',
  orders: 'Pedidos a domicilio',
  cash_shifts: 'Turnos de caja',
  water_movements: 'Movimientos de litros',
  quality_checks: 'Controles sanitarios',
  audit_log: 'Eventos de auditoría',
}

export function ControlApp() {
  const [creds, setCreds] = useState<ControlCredentials | null>(null)
  const queryClient = useQueryClient()
  useEffect(() => {
    try { sessionStorage.removeItem('llenapp-control-session') } catch { /* Storage can be unavailable. */ }
  }, [])

  if (!creds) {
    return (
      <UnlockControl onUnlocked={setCreds} />
    )
  }

  return (
    <ControlDashboard
      creds={creds}
      onSignOut={() => {
        void creds.client.auth.signOut({ scope: 'local' })
        queryClient.clear()
        setCreds(null)
      }}
    />
  )
}

function UnlockControl({ onUnlocked }: { onUnlocked: (c: ControlCredentials) => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [pending, setPending] = useState<{ creds: ControlCredentials; factorId: string; qrCode?: string; secret?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    let candidate = pending?.creds
    let verified = false
    try {
      if (pending) {
        const result = await pending.creds.client.auth.mfa.challengeAndVerify({
          factorId: pending.factorId, code: code.trim(),
        })
        if (result.error) throw new Error('El código de verificación no es válido.')
        verified = true
        await callControl(pending.creds, { action: 'overview' })
        onUnlocked(pending.creds)
      } else {
        if (!email.trim() || !password) throw new Error('Completa el correo y la contraseña.')
        candidate = createControlSession()
        const login = await candidate.client.auth.signInWithPassword({ email: email.trim(), password })
        if (login.error) throw new Error('No se pudo iniciar sesión con esos datos.')
        const factors = await candidate.client.auth.mfa.listFactors()
        const factor = factors.data?.totp.find(({ status }) => status === 'verified')
        if (factors.error) throw new Error('No se pudo comprobar el autenticador.')
        if (factor) {
          setPending({ creds: candidate, factorId: factor.id })
        } else {
          const allowed = await candidate.client.rpc('control_can_enroll_totp')
          if (allowed.error || allowed.data !== true) throw new Error('Esta cuenta no está autorizada para Control.')
          const enrolled = await candidate.client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'LlenApp Control' })
          if (enrolled.error || !enrolled.data.totp) throw new Error('No se pudo registrar el autenticador de Control.')
          setPending({
            creds: candidate, factorId: enrolled.data.id,
            qrCode: enrolled.data.totp.qr_code, secret: enrolled.data.totp.secret,
          })
        }
      }
    } catch (err) {
      if (candidate && (!pending || verified)) {
        void candidate.client.auth.signOut({ scope: 'local' })
        setPending(null)
      }
      setError((err as Error).message)
    } finally {
      setPassword('')
      setCode('')
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-svh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <LlenappWordmark size="md" />
            <span className="rounded border px-2 py-0.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
              Control
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground">
            <ShieldCheck className="size-3.5 text-primary" aria-hidden /> Proveedor
          </span>
        </div>

        <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-lg border bg-card p-6">
          <div>
            <h1 className="font-display text-xl font-extrabold tracking-tight">Consola maestra de LlenApp</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Accede con tu cuenta de operador y el código de tu aplicación de autenticación.
            </p>
          </div>
          {pending ? (
            <>
              {pending.qrCode && (
                <div className="space-y-2">
                  <p className="text-sm">Escanea este código con tu aplicación de autenticación.</p>
                  <img src={pending.qrCode} alt="Código QR para el autenticador" className="size-40 rounded bg-white p-2" />
                  <details className="text-xs text-muted-foreground">
                    <summary>Introducir clave manualmente</summary>
                    <code className="break-all">{pending.secret}</code>
                  </details>
                </div>
              )}
              <Field id="c-code" label="Código de autenticación">
                <Input id="c-code" inputMode="numeric" autoComplete="one-time-code" value={code}
                  onChange={(e) => setCode(e.target.value)} autoFocus />
              </Field>
            </>
          ) : (
            <>
              <Field id="c-email" label="Correo">
                <Input id="c-email" type="email" autoComplete="username" value={email}
                  onChange={(e) => setEmail(e.target.value)} autoFocus />
              </Field>
              <Field id="c-password" label="Contraseña">
                <Input id="c-password" type="password" autoComplete="current-password" value={password}
                  onChange={(e) => setPassword(e.target.value)} />
              </Field>
            </>
          )}
          <ErrorText>{error}</ErrorText>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
            Entrar al control
          </Button>
        </form>
      </div>
    </div>
  )
}

function ControlDashboard({ creds, onSignOut }: { creds: ControlCredentials; onSignOut: () => void }) {
  const queryClient = useQueryClient()
  const [section, setSection] = useState<'tenants' | 'database' | 'audit'>('tenants')
  const [wizard, setWizard] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | ControlTenant['license']['status']>('all')

  const overview = useQuery({
    queryKey: ['control-overview'],
    queryFn: () => callControl<OverviewData>(creds, { action: 'overview' }),
  })

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['control-overview'] })
    queryClient.invalidateQueries({ queryKey: ['control-db-health'] })
  }

  const tenants = overview.data?.tenants ?? []
  const modules = overview.data?.modules ?? []
  const totalUsd30d = tenants.reduce((s, t) => s + Number(t.usd_30d), 0)
  const activeCount = tenants.filter((t) => t.license.status === 'active').length
  const warningCount = tenants.filter((t) => t.license.status === 'warning').length
  const suspendedCount = tenants.filter((t) => t.license.status === 'suspended').length
  const estimatedMrr = tenants
    .filter((t) => t.license.status !== 'suspended')
    // Same monthly prices published on llenapp.com: Básico $15, Pro $29.
    .reduce((s, t) => s + (PRO_MODULES.some((m) => t.modules.includes(m)) ? 29 : 15), 0)

  const q = search.trim().toLowerCase()
  const filteredTenants = tenants.filter((t) => {
    if (statusFilter !== 'all' && t.license.status !== statusFilter) return false
    if (!q) return true
    return (
      t.name.toLowerCase().includes(q) ||
      t.slug.toLowerCase().includes(q) ||
      (t.owner?.email ?? '').toLowerCase().includes(q) ||
      (t.owner?.name ?? '').toLowerCase().includes(q)
    )
  })
  const selectedTenant = filteredTenants.find((t) => t.id === expanded) ?? filteredTenants[0] ?? null

  return (
    <div className="relative min-h-svh overflow-x-clip bg-background">
      <div
        aria-hidden
        className="pointer-events-none fixed -top-40 left-1/2 h-[420px] w-[780px] -translate-x-1/2 rounded-full bg-primary/12 blur-[130px]"
      />
      <header className="sticky top-0 z-20 border-b border-border/80 bg-background/85 backdrop-blur-xl safe-top">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3 md:px-8">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2.5">
              <LlenappWordmark size="md" />
              <span className="rounded-full border border-primary/35 bg-primary/10 px-2.5 py-0.5 text-[10px] font-bold tracking-[0.08em] text-primary uppercase">
                Control
              </span>
            </div>
            <nav className="flex items-center gap-1 rounded-full border border-border bg-card p-1" aria-label="Secciones de control">
              <button
                type="button"
                onClick={() => setSection('tenants')}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors',
                  section === 'tenants' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Building2 className="size-3.5" aria-hidden /> Empresas ({tenants.length})
              </button>
              <button
                type="button"
                onClick={() => setSection('database')}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors',
                  section === 'database' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Database className="size-3.5" aria-hidden /> Base de datos
              </button>
              <button type="button" onClick={() => setSection('audit')}
                className={cn('h-8 rounded-full px-3.5 text-xs font-semibold',
                  section === 'audit' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}>
                Auditoría
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden lg:block">
              <ThemeToggle />
            </div>
            <Button size="sm" className="rounded-full px-4 font-bold" onClick={() => setWizard(true)}>
              <Plus aria-hidden /> Nueva empresa
            </Button>
            <Button variant="ghost" size="sm" className="rounded-full" onClick={onSignOut}>
              <LogOut aria-hidden /> Salir
            </Button>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-6xl space-y-6 px-5 py-6 md:px-8">
        {section === 'audit' ? <ControlAudit creds={creds} /> : section === 'database' ? (
          <DatabaseConsole creds={creds} tenants={tenants} modules={modules} />
        ) : (
          <>
            {/* Bento Ejecutivo Simétrico */}
            <section className="grid gap-4 lg:grid-cols-12">
              <div className="grid grid-cols-2 gap-3 rounded-3xl border border-border/80 bg-card p-5 sm:grid-cols-4 lg:col-span-8">
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">Empresas</p>
                  <p className="mt-1.5 font-display text-2xl font-extrabold tabular-nums md:text-3xl">{tenants.length}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Registradas</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">Activas</p>
                  <p className="mt-1.5 font-display text-2xl font-extrabold text-success tabular-nums md:text-3xl">{activeCount}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Operando</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">Aviso / Pausa</p>
                  <p className="mt-1.5 font-display text-2xl font-extrabold tabular-nums md:text-3xl">
                    {warningCount} <span className="text-muted-foreground">/</span> {suspendedCount}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Seguimiento</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">MRR est.</p>
                  <p className="mt-1.5 font-display text-2xl font-extrabold text-primary tabular-nums md:text-3xl">{formatUsd(estimatedMrr)}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">Básico $15 · Pro $29</p>
                </div>
              </div>

              <div className="flex flex-col justify-between rounded-3xl border border-primary/35 bg-card p-5 lg:col-span-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">Volumen plantas (30d)</p>
                    <p className="mt-1.5 font-display text-2xl font-extrabold tabular-nums md:text-3xl">{formatUsd(totalUsd30d)}</p>
                  </div>
                  <Button size="sm" className="rounded-full font-bold" onClick={() => setWizard(true)}>
                    <Plus aria-hidden /> Alta
                  </Button>
                </div>
                <div className="mt-4 space-y-1.5">
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>Salud de cartera</span>
                    <span className="font-mono tabular-nums">{tenants.length ? Math.round((activeCount / tenants.length) * 100) : 0}% al día</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-background">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{ width: `${tenants.length ? Math.round((activeCount / tenants.length) * 100) : 0}%` }}
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Filter Pill Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
                  <Input
                    className="h-9 w-64 rounded-full pl-9 text-xs"
                    placeholder="Buscar planta, slug o dueño…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div className="inline-flex rounded-full border border-border bg-card p-1">
                  {(
                    [
                      ['all', 'Todas'],
                      ['active', 'Activas'],
                      ['warning', 'Por vencer'],
                      ['suspended', 'Suspendidas'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setStatusFilter(key)}
                      className={cn(
                        'rounded-full px-3 py-1 text-xs font-semibold transition-colors',
                        statusFilter === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="rounded-full"
                disabled={filteredTenants.length === 0}
                onClick={() =>
                  downloadCsv(
                    `llenapp_empresas_${new Date().toISOString().slice(0, 10)}`,
                    ['Empresa', 'Slug', 'Estado licencia', 'Vencimiento', 'Dueño', 'Correo dueño', 'Ventas 30d', 'Facturado 30d USD', 'Clientes'],
                    filteredTenants.map((t) => [
                      t.name,
                      t.slug,
                      LICENSE_BADGE[t.license.status].label,
                      t.license.due ?? '',
                      t.owner?.name ?? '',
                      t.owner?.email ?? '',
                      t.sales_30d,
                      Number(t.usd_30d),
                      t.customers,
                    ]),
                  )
                }
              >
                <Download aria-hidden /> CSV
              </Button>
            </div>

            <ErrorText>{overview.isError ? (overview.error as Error).message : null}</ErrorText>
            {overview.isPending && <Skeleton className="h-64 rounded-3xl" />}

            {/* Master–Detail Bento Container */}
            {!overview.isPending && filteredTenants.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-3xl border border-border/80 bg-card px-6 py-14 text-center">
                <span className="flex size-12 items-center justify-center rounded-2xl border border-border bg-background text-muted-foreground">
                  <Building2 className="size-5" aria-hidden />
                </span>
                <p className="mt-4 font-display text-lg font-extrabold tracking-tight">
                  {tenants.length === 0 ? 'Sin plantas registradas' : 'Sin coincidencias'}
                </p>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
                  {tenants.length === 0
                    ? 'Crea la primera planta cliente para activar su POS, inventario de tanques y portal de pedidos.'
                    : 'Ninguna planta coincide con la búsqueda o el filtro de licencia actual.'}
                </p>
                {tenants.length === 0 && (
                  <Button size="sm" className="mt-5 rounded-full px-5 font-bold" onClick={() => setWizard(true)}>
                    <Plus aria-hidden /> Crear primera planta
                  </Button>
                )}
              </div>
            ) : !overview.isPending && selectedTenant ? (
              <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
                {/* Master List */}
                <aside className="space-y-2 rounded-3xl border border-border/80 bg-card p-3">
                  <p className="px-2.5 pt-1 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                    Plantas ({filteredTenants.length})
                  </p>
                  <div className="space-y-1.5">
                    {filteredTenants.map((t) => {
                      const lic = LICENSE_BADGE[t.license.status]
                      const health = computeHealth(t)
                      const isSelected = selectedTenant.id === t.id
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setExpanded(t.id)}
                          className={cn(
                            'flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition-colors',
                            isSelected
                              ? 'border-primary/60 bg-primary/10'
                              : 'border-transparent hover:border-border hover:bg-secondary/50',
                          )}
                        >
                          <span className={cn('size-2.5 shrink-0 rounded-full', health.dotClass)} title={`Salud ${health.score}/100`} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-display text-sm font-extrabold tracking-tight">{t.name}</p>
                            <p className="truncate font-mono text-[11px] text-muted-foreground">/{t.slug}</p>
                          </div>
                          <div className="text-right">
                            <p className="font-mono text-xs font-bold tabular-nums">{formatUsd(Number(t.usd_30d))}</p>
                            <Badge variant={lic.variant} className="mt-0.5 text-[10px]">{lic.label}</Badge>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </aside>

                {/* Detail Bento Panel */}
                <section className="overflow-hidden rounded-3xl border border-border/80 bg-card">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 px-5 py-4">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h2 className="font-display text-xl font-extrabold tracking-tight">{selectedTenant.name}</h2>
                        <Badge variant={computeHealth(selectedTenant).badgeVariant}>
                          Salud {computeHealth(selectedTenant).score}/100
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {selectedTenant.owner ? `${selectedTenant.owner.name || selectedTenant.owner.email} (${selectedTenant.owner.email})` : 'Sin dueño asignado'}
                        {' · '}
                        {selectedTenant.members} persona(s) · {selectedTenant.customers} cliente(s)
                        {totalUsd30d > 0 ? ` · ${Math.round((Number(selectedTenant.usd_30d) / totalUsd30d) * 100)}% del volumen` : ''}
                      </p>
                    </div>
                    <Badge variant={LICENSE_BADGE[selectedTenant.license.status].variant}>
                      {LICENSE_BADGE[selectedTenant.license.status].label}
                    </Badge>
                  </div>

                  <TenantExpanded
                    key={selectedTenant.id}
                    creds={creds}
                    tenant={selectedTenant}
                    modules={modules}
                    onChanged={refresh}
                    onDeleted={() => {
                      setExpanded(null)
                      refresh()
                    }}
                  />
                </section>
              </div>
            ) : null}
          </>
        )}
      </main>

      {wizard && <ControlWizard creds={creds} onClose={() => setWizard(false)} onDone={refresh} />}
    </div>
  )
}

function DatabaseConsole({
  creds,
  tenants,
  modules,
}: {
  creds: ControlCredentials
  tenants: ControlTenant[]
  modules: ModuleDef[]
}) {
  const health = useQuery({
    queryKey: ['control-db-health'],
    queryFn: () => callControl<DbHealth>(creds, { action: 'db_health' }),
  })

  const h = health.data
  // Supabase Free plan includes 500 MB database storage (524,288,000 bytes).
  const FREE_QUOTA_BYTES = 500 * 1024 * 1024
  const pct = h ? Math.min(100, (h.db_size_bytes / FREE_QUOTA_BYTES) * 100) : 0

  function downloadDirectoryBackup() {
    const payload = {
      exported_at: new Date().toISOString(),
      supabase_url: creds.supabaseUrl,
      db_health: h ?? null,
      modules,
      tenants,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `llenapp-directorio-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Base de datos y arquitectura</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Estado en vivo de tu motor PostgreSQL en Supabase, aislamiento multiempresa y ciclo de respaldos.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => health.refetch()} disabled={health.isFetching}>
            <RefreshCw className={health.isFetching ? 'animate-spin' : ''} aria-hidden /> Actualizar
          </Button>
          <Button size="sm" onClick={downloadDirectoryBackup}>
            <Download aria-hidden /> Respaldo directorio (.json)
          </Button>
        </div>
      </div>

      <ErrorText>{health.isError ? (health.error as Error).message : null}</ErrorText>

      {health.isPending ? (
        <Skeleton className="h-44" />
      ) : h ? (
        <>
          <section className="grid gap-4 md:grid-cols-3">
            <div className="rounded-lg border bg-card p-5 md:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                  Almacenamiento PostgreSQL {h.postgres_version}
                </span>
                <HardDrive className="size-4 text-muted-foreground" aria-hidden />
              </div>
              <div className="mt-2 flex items-baseline justify-between gap-2">
                <span className="font-display text-3xl font-extrabold tabular-nums">{h.db_size_pretty}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {pct.toFixed(1)} % de 500 MB (Plan Free) · 8 GB en Plan Pro
                </span>
              </div>
              <div className="mt-3 h-3 overflow-hidden rounded-full border bg-background" aria-hidden>
                <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.max(2, pct)}%` }} />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                100.000 ventas ocupan ~45 MB. Con esta arquitectura una sola base soporta decenas de plantas embotelladoras sin costo extra.
              </p>
            </div>

            <div className="rounded-lg border bg-card p-5">
              <span className="text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">
                Última tasa BCV en base
              </span>
              <p className="mt-2 font-display text-3xl font-extrabold tabular-nums">
                {h.latest_bcv ? formatRate(Number(h.latest_bcv.rate_ves)) : '—'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {h.latest_bcv ? `Fecha valor ${formatDate(h.latest_bcv.rate_date)}` : 'Sin tasa BCV registrada'}
              </p>
              <p className="mt-3 text-xs text-muted-foreground">
                Compartida automáticamente con todas las plantas activas mediante <code className="font-mono">sync-bcv</code>.
              </p>
            </div>
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border bg-card">
              <h2 className="border-b px-4 py-3 text-base font-extrabold">Registros totales en el sistema</h2>
              <ul className="divide-y text-sm">
                {Object.entries(TABLE_LABELS).map(([key, label]) => (
                  <li key={key} className="flex items-center justify-between px-4 py-2.5">
                    <span className="text-muted-foreground">{label}</span>
                    <span className="font-mono font-semibold tabular-nums">{h.counts[key] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-4">
              <div className="rounded-lg border bg-card p-4">
                <h2 className="text-base font-extrabold">Cómo se administra en el día a día</h2>
                <ul className="mt-3 space-y-2.5 text-xs text-muted-foreground">
                  <li className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span>
                      <strong className="text-foreground">Alta y corte sin SQL:</strong> cada cliente nuevo se crea desde <strong>Nueva empresa</strong> con su propio <code className="font-mono">/slug</code>, dueño y módulos. Si se atrasa en la mensualidad, cambias su licencia a <em>Aviso</em> o <em>Suspendida</em> en un clic.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span>
                      <strong className="text-foreground">Aislamiento total (RLS):</strong> PostgreSQL exige <code className="font-mono">tenant_id</code> en cada fila; una planta jamás puede leer ni tocar productos, clientes ni ventas de otra.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span>
                      <strong className="text-foreground">Contabilidad blindada + limpieza inteligente:</strong> ventas, turnos y auditoría son inmutables (solo se anulan dejando rastro), mientras que productos o clientes creados por error sin historial sí se eliminan limpio.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span>
                      <strong className="text-foreground">Evolución segura:</strong> todo cambio futuro de tablas va versionado en <code className="font-mono">supabase/migrations</code> ({h.migrations.length} migraciones activas).
                    </span>
                  </li>
                </ul>
              </div>

              <div className="rounded-lg border bg-card">
                <h2 className="border-b px-4 py-2.5 text-sm font-extrabold">
                  Migraciones aplicadas ({h.migrations.length})
                </h2>
                <ul className="max-h-48 divide-y overflow-y-auto text-xs [scrollbar-width:thin]">
                  {h.migrations.map((m) => (
                    <li key={m.version} className="flex items-center justify-between px-4 py-2">
                      <span className="truncate font-medium">{m.name}</span>
                      <span className="font-mono text-muted-foreground">{m.version}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </>
      ) : null}
    </div>
  )
}


function TenantExpanded({
  creds,
  tenant,
  modules,
  onChanged,
  onDeleted,
}: {
  creds: ControlCredentials
  tenant: ControlTenant
  modules: ModuleDef[]
  onChanged: () => void
  onDeleted: () => void
}) {
  const [licStatus, setLicStatus] = useState<ControlTenant['license']['status']>(tenant.license.status)
  const [licDue, setLicDue] = useState(tenant.license.due ?? '')
  const [licMsg, setLicMsg] = useState(tenant.license.message ?? '')
  const [addingOwner, setAddingOwner] = useState(false)
  const [purgeMode, setPurgeMode] = useState<'reset' | 'delete' | null>(null)

  const members = useQuery({
    queryKey: ['control-members', tenant.id],
    queryFn: () => callControl<{ members: MemberRow[] }>(creds, { action: 'members', tenant_id: tenant.id }),
  })

  const stats = useQuery({
    queryKey: ['control-stats', tenant.id],
    queryFn: () => callControl<TenantStats>(creds, { action: 'stats', tenant_id: tenant.id, days: 14 }),
  })

  const toggleMod = useMutation({
    mutationFn: (v: { code: string; enabled: boolean }) =>
      callControl(creds, { action: 'set_module', tenant_id: tenant.id, module_code: v.code, enabled: v.enabled }),
    onSuccess: onChanged,
  })

  const saveLicense = useMutation({
    mutationFn: () =>
      callControl(creds, {
        action: 'set_license',
        tenant_id: tenant.id,
        status: licStatus,
        due: licDue || null,
        message: licMsg.trim() || null,
      }),
    onSuccess: onChanged,
  })

  const removeMember = useMutation({
    mutationFn: (userId: string) => callControl(creds, { action: 'remove_member', tenant_id: tenant.id, user_id: userId }),
    onSuccess: () => {
      members.refetch()
      onChanged()
    },
  })

  const base = creds.clientOrigin.replace(/\/+$/, '')
  const maxDayUsd = Math.max(1, ...(stats.data?.days.map((d) => Number(d.usd)) ?? [1]))

  const applyPlan = useMutation({
    mutationFn: async (plan: 'base' | 'pro') => {
      for (const code of PRO_MODULES) {
        const shouldEnable = plan === 'pro'
        const isEnabled = tenant.modules.includes(code)
        if (isEnabled !== shouldEnable) {
          await callControl(creds, { action: 'set_module', tenant_id: tenant.id, module_code: code, enabled: shouldEnable })
        }
      }
    },
    onSuccess: onChanged,
  })

  return (
    <div className="space-y-5 px-5 py-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Creada: {formatDate(tenant.created_at.slice(0, 10))}
          {' · '}Última venta: {tenant.last_sale_at ? formatDate(tenant.last_sale_at.slice(0, 10)) : 'ninguna'}
          {' · '}Último acceso: {tenant.last_login_at ? formatDate(tenant.last_login_at.slice(0, 10)) : 'nunca'}
        </span>
        <div className="flex flex-wrap items-center gap-3">
          <a href={`${base}/login`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
            Centro de empresa <ExternalLink className="size-3.5" aria-hidden />
          </a>
          <a href={`${base}/${tenant.slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-muted-foreground hover:text-foreground hover:underline">
            Portal pedidos (/{tenant.slug}) <ExternalLink className="size-3.5" aria-hidden />
          </a>
        </div>
      </div>

      {/* Pulso e inventario de los últimos 14 días */}
      {stats.data && (
        <div className="grid gap-3 rounded-md border bg-background/50 p-3.5 sm:grid-cols-[1fr_220px]">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
              Actividad últimos 14 días ($)
            </p>
            <div className="mt-2 flex h-14 items-end gap-1" aria-label="Ventas diarias de los últimos 14 días">
              {stats.data.days.map((d) => {
                const h = Number(d.usd) > 0 ? Math.max(12, Math.round((Number(d.usd) / maxDayUsd) * 100)) : 4
                return (
                  <div key={d.date} className="group relative flex h-full flex-1 items-end" title={`${d.date}: ${formatUsd(Number(d.usd))} (${d.sales} ventas, ${d.orders} pedidos)`}>
                    <div
                      className={cn('w-full rounded-t-xs transition-all', Number(d.usd) > 0 ? 'bg-primary' : 'bg-border')}
                      style={{ height: `${h}%` }}
                    />
                  </div>
                )
              })}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded border bg-card p-2">
              <p className="text-muted-foreground">Productos</p>
              <p className="font-display text-base font-extrabold tabular-nums">{stats.data.products}</p>
            </div>
            <div className="rounded border bg-card p-2">
              <p className="text-muted-foreground">Tanques</p>
              <p className="font-display text-base font-extrabold tabular-nums">{stats.data.tanks}</p>
            </div>
            <div className="rounded border bg-card p-2">
              <p className="text-muted-foreground">Clientes</p>
              <p className="font-display text-base font-extrabold tabular-nums">{stats.data.customers}</p>
            </div>
            <div className="rounded border bg-card p-2">
              <p className="text-muted-foreground">Pedidos abiertos</p>
              <p className="font-display text-base font-extrabold tabular-nums">{stats.data.open_orders}</p>
            </div>
          </div>
        </div>
      )}

      {/* Módulos */}
      <div>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">Módulos contratados</h3>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 rounded-full px-2.5 text-[11px]"
              disabled={applyPlan.isPending}
              onClick={() => applyPlan.mutate('base')}
            >
              Aplicar Básico
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 rounded-full border-primary/50 px-2.5 text-[11px] text-primary"
              disabled={applyPlan.isPending}
              onClick={() => applyPlan.mutate('pro')}
            >
              Aplicar Pro
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {modules.map((m) => {
            const on = tenant.modules.includes(m.code)
            return (
              <button
                key={m.code}
                type="button"
                aria-pressed={on}
                disabled={m.code === 'core' || toggleMod.isPending}
                onClick={() => toggleMod.mutate({ code: m.code, enabled: !on })}
                className={cn(
                  'h-8 rounded-full border px-3 text-xs font-bold transition-colors disabled:cursor-not-allowed',
                  on ? 'border-primary bg-primary/15 text-foreground' : 'text-muted-foreground hover:bg-secondary',
                )}
              >
                {m.name}
              </button>
            )
          })}
        </div>
        <ErrorText>{toggleMod.isError ? (toggleMod.error as Error).message : null}</ErrorText>
      </div>

      {/* Licencia y cobro */}
      <div className="rounded-md border bg-background/50 p-3.5">
        <h3 className="mb-3 text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">Licencia y cobro mensual</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field
            id={`lic-st-${tenant.id}`}
            label="Estado"
            hint={licStatus === 'active' ? 'Opera normal' : licStatus === 'warning' ? 'Solo el dueño ve el aviso' : 'Pausa ventas y portal web'}
          >
            <Select id={`lic-st-${tenant.id}`} value={licStatus} onChange={(e) => setLicStatus(e.target.value as ControlTenant['license']['status'])}>
              <option value="active">Activa</option>
              <option value="warning">Aviso de cobro</option>
              <option value="suspended">Suspendida</option>
            </Select>
          </Field>
          <Field id={`lic-due-${tenant.id}`} label="Fecha de vencimiento">
            <Input id={`lic-due-${tenant.id}`} type="date" value={licDue} onChange={(e) => setLicDue(e.target.value)} />
          </Field>
          <Field id={`lic-msg-${tenant.id}`} label="Mensaje para el dueño">
            <Input
              id={`lic-msg-${tenant.id}`}
              placeholder="Ej: Tu mensualidad vence el viernes"
              value={licMsg}
              maxLength={300}
              onChange={(e) => setLicMsg(e.target.value)}
            />
          </Field>
        </div>
        <ErrorText>{saveLicense.isError ? (saveLicense.error as Error).message : null}</ErrorText>
        <div className="mt-3 flex items-center gap-3">
          <Button size="sm" onClick={() => saveLicense.mutate()} disabled={saveLicense.isPending}>
            {saveLicense.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Guardar licencia
          </Button>
          {saveLicense.isSuccess && <span className="text-xs text-muted-foreground">Licencia actualizada.</span>}
        </div>
      </div>

      {/* Personas */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold tracking-[0.06em] text-muted-foreground uppercase">Personas de la empresa</h3>
          <Button size="sm" variant="outline" onClick={() => setAddingOwner(true)}>
            <UserPlus aria-hidden /> Asignar dueño
          </Button>
        </div>
        <ul className="divide-y rounded-md border">
          {members.isPending && <li className="p-3"><Skeleton className="h-8" /></li>}
          {members.data?.members.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{m.full_name || 'Sin nombre'}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {m.email} · {m.last_sign_in_at ? `entró el ${formatDate(m.last_sign_in_at.slice(0, 10))}` : 'nunca ha entrado'}
                </p>
              </div>
              {!m.is_active && <Badge variant="outline">Inactivo</Badge>}
              <Badge variant={m.role === 'owner' ? 'info' : 'secondary'}>{ROLE_LABELS[m.role as Role] ?? m.role}</Badge>
              <Button
                size="sm"
                variant="ghost"
                disabled={removeMember.isPending}
                onClick={() => {
                  if (window.confirm(`¿Quitar el acceso de ${m.full_name || m.email} a ${tenant.name}?`)) {
                    removeMember.mutate(m.user_id)
                  }
                }}
              >
                <UserMinus aria-hidden /> Quitar
              </Button>
            </li>
          ))}
        </ul>
      </div>

      {/* Zona de peligro */}
      <div className="space-y-2 rounded-md border border-destructive/30 p-3">
        <h3 className="text-xs font-semibold tracking-[0.06em] text-destructive uppercase">Zona de peligro</h3>
        <p className="text-xs text-muted-foreground">Reiniciar deja la empresa limpia con turnos y plantillas por defecto. Eliminar borra todo.</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="destructive" onClick={() => setPurgeMode('reset')}>
            <RotateCcw aria-hidden /> Reiniciar datos
          </Button>
          <Button size="sm" variant="destructive" onClick={() => setPurgeMode('delete')}>
            <Trash2 aria-hidden /> Eliminar empresa
          </Button>
        </div>
      </div>

      {addingOwner && (
        <AddOwnerModal
          creds={creds}
          tenant={tenant}
          onClose={() => setAddingOwner(false)}
          onDone={() => {
            members.refetch()
            onChanged()
          }}
        />
      )}
      {purgeMode && (
        <PurgeModal
          creds={creds}
          tenant={tenant}
          mode={purgeMode}
          onClose={() => setPurgeMode(null)}
          onDone={purgeMode === 'delete' ? onDeleted : onChanged}
        />
      )}
    </div>
  )
}

function AddOwnerModal({
  creds,
  tenant,
  onClose,
  onDone,
}: {
  creds: ControlCredentials
  tenant: ControlTenant
  onClose: () => void
  onDone: () => void
}) {
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: () =>
      callControl(creds, {
        action: 'add_owner',
        tenant_id: tenant.id,
        full_name: f.name.trim(),
        email: f.email.trim(),
        password: f.password,
      }),
    onSuccess: () => {
      onDone()
      onClose()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (f.name.trim().length < 2) return setError('Escribe el nombre.')
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return setError('Correo no válido.')
    if (f.password.length < 8) return setError('Mínimo 8 caracteres.')
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Asignar dueño a {tenant.name}</DialogTitle>
          <DialogDescription>Se crea su cuenta con contraseña temporal.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <Field id="ao-n" label="Nombre"><Input id="ao-n" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
          <Field id="ao-e" label="Correo"><Input id="ao-e" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field id="ao-p" label="Contraseña temporal"><Input id="ao-p" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
          <ErrorText>{error ?? (save.isError ? (save.error as Error).message : null)}</ErrorText>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={save.isPending}>Crear dueño</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PurgeModal({
  creds,
  tenant,
  mode,
  onClose,
  onDone,
}: {
  creds: ControlCredentials
  tenant: ControlTenant
  mode: 'reset' | 'delete'
  onClose: () => void
  onDone: () => void
}) {
  const [typed, setTyped] = useState('')
  const run = useMutation({
    mutationFn: () =>
      callControl(creds, {
        action: mode === 'reset' ? 'reset_tenant' : 'delete_tenant',
        tenant_id: tenant.id,
        confirm_slug: typed.trim().toLowerCase(),
      }),
    onSuccess: () => {
      onDone()
      onClose()
    },
  })
  const ok = typed.trim().toLowerCase() === tenant.slug

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === 'reset' ? `Reiniciar ${tenant.name}` : `Eliminar ${tenant.name}`}</DialogTitle>
          <DialogDescription>
            {mode === 'reset'
              ? 'Borra ventas, pedidos, clientes, cajas, productos y tanques, y restaura caja principal, turnos y plantillas por defecto.'
              : 'Elimina la empresa por completo con todos sus registros.'}
          </DialogDescription>
        </DialogHeader>
        <Field id="p-slug" label={`Escribe ${tenant.slug} para confirmar`}>
          <Input id="p-slug" className="font-mono" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
        </Field>
        <ErrorText>{run.isError ? (run.error as Error).message : null}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button variant="destructive" disabled={!ok || run.isPending} onClick={() => run.mutate()}>
            {mode === 'reset' ? 'Reiniciar datos' : 'Eliminar empresa'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
