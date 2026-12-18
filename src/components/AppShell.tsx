import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useMatch } from 'react-router'
import type { LucideIcon } from 'lucide-react'
import { AlertTriangle, ChevronRight, ChevronUp, ExternalLink, KeyRound, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search, ShoppingCart, Truck } from 'lucide-react'
import { useAuth, ROLE_LABELS } from '@/auth/context'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { LlenappWordmark, Logo } from '@/components/Logo'
import { TenantSwitcher } from '@/components/TenantSwitcher'
import { ChangePasswordDialog } from '@/components/ChangePasswordDialog'
import { InstallAppButton } from '@/components/InstallAppButton'
import { RealtimeOrdersNotifier } from '@/components/RealtimeOrdersNotifier'
import { ThemeToggle } from '@/components/ThemeToggle'
import { DEMO_SELLER_PIN, isDemoMembership } from '@/lib/demo'
import { formatDate } from '@/lib/format'
import { portalUrl } from '@/lib/orders'
import { cn } from '@/lib/utils'

export type NavGroup = 'Operación' | 'Planta' | 'Dirección'

export type NavItem = {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
  /** Shown in the phone bottom bar; the rest go under "Más". */
  mobile?: boolean
  group?: NavGroup
}

function initials(name: string | null | undefined) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? 'U') + (parts[1]?.[0] ?? '')).toUpperCase()
}

/**
 * Owner/Admin ERP Shell — Brand Manual v1.0 ("Tinta, marfil y un solo azul"):
 * - Surfaces (Identidad 2.1): Noche #0B111D background, #121A29 cards, #24304A 1px borders, zero dark shadows.
 * - Color discipline: zero rainbow icons; Eléctrico #1F3BFF is reserved for primary action ("Punto de venta") & liquid fills.
 * - Page 9 Rule 3: Plant identity signs at the top; LlenApp signs subtly at the foot.
 */
export function AppShell({ nav, title }: { nav: NavItem[]; title?: string }) {
  const { user, membership, signOut, hasModule } = useAuth()
  const companyName = title ?? membership?.tenant_name
  const roleLabel = membership ? ROLE_LABELS[membership.role] : 'Equipo'
  const [changingPassword, setChangingPassword] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sidebar-collapsed') === '1'
    } catch {
      return false
    }
  })
  const [navSearch, setNavSearch] = useState('')
  const [accountOpen, setAccountOpen] = useState(false)

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem('sidebar-collapsed', next ? '1' : '0')
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  useEffect(() => {
    document.title = companyName ? `${companyName} · Panel | LlenApp` : 'Panel · LlenApp'
  }, [companyName])

  const hasPos = hasModule('pos')
  const hasDelivery = hasModule('delivery')
  const hasWeb = hasModule('web_orders') && !!membership?.tenant_slug
  const isDashboard = useMatch('/panel') !== null
  const isDemo = isDemoMembership(membership)

  const mobileNav = nav.filter((i) => i.mobile !== false)
  const overflow = nav.length > mobileNav.length
  const bottomNav: NavItem[] = overflow ? [...mobileNav, { to: moreHref(nav), label: 'Más', icon: Menu }] : mobileNav

  const q = navSearch.trim().toLowerCase()
  const visibleNav = q ? nav.filter((i) => i.label.toLowerCase().includes(q)) : nav
  const groups: NavGroup[] = ['Operación', 'Planta', 'Dirección']
  const grouped = groups
    .map((g) => ({ group: g, items: visibleNav.filter((i) => (i.group ?? 'Operación') === g) }))
    .filter((g) => g.items.length > 0)

  return (
    <div className="min-h-svh md:flex">
      {/* Sidebar (tablet / desktop) — Workly-inspired collapsible mode */}
      <aside
        className={cn(
          'sticky top-0 hidden h-svh shrink-0 flex-col border-r border-border/80 bg-card transition-[width] duration-200 safe-top md:flex',
          collapsed ? 'w-[74px]' : 'w-64',
        )}
      >
        <div className={cn('flex h-13 items-center gap-2 pt-1', collapsed ? 'justify-center px-2' : 'justify-between px-4')}>
          {!collapsed && <Logo name={companyName} className="min-w-0 flex-1" />}
          <div className="flex items-center gap-1">
            {!collapsed && hasWeb && (
              <a
                href={portalUrl(membership!.tenant_slug)}
                target="_blank"
                rel="noreferrer"
                title="Abrir portal público de pedidos"
                aria-label="Abrir portal público de pedidos"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/80 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <ExternalLink className="size-3.5" strokeWidth={1.75} aria-hidden />
              </a>
            )}
            <button
              type="button"
              onClick={toggleCollapsed}
              title={collapsed ? 'Expandir menú' : 'Colapsar menú'}
              aria-label={collapsed ? 'Expandir menú' : 'Colapsar menú'}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/80 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              {collapsed ? <PanelLeftOpen className="size-4" strokeWidth={1.75} aria-hidden /> : <PanelLeftClose className="size-4" strokeWidth={1.75} aria-hidden />}
            </button>
          </div>
        </div>

        {!collapsed && (
          <div className="px-4 pb-2 empty:hidden">
            <TenantSwitcher />
          </div>
        )}

        {/* Direct operational launchers (/pos & /reparto) */}
        {(hasPos || hasDelivery) && (
          <div className={cn('grid gap-1.5 pb-3', collapsed ? 'grid-cols-1 px-2.5' : hasPos && hasDelivery ? 'grid-cols-[1fr_auto] px-4' : 'grid-cols-1 px-4')}>
            {hasPos && (
              <Button asChild size="sm" className={cn('justify-center rounded-xl font-bold', collapsed && 'px-0')} title="Punto de venta">
                <Link to="/pos">
                  <ShoppingCart strokeWidth={1.75} aria-hidden />
                  {!collapsed && 'Punto de venta'}
                </Link>
              </Button>
            )}
            {hasDelivery && !collapsed && (
              <Button asChild size="sm" variant="outline" className="rounded-xl" title="Abrir vista de repartidor">
                <Link to="/reparto">
                  <Truck strokeWidth={1.75} aria-hidden />
                  {!hasPos && 'Modo reparto'}
                </Link>
              </Button>
            )}
          </div>
        )}

        {!collapsed && (
          <div className="px-3 pb-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <input
                type="search"
                value={navSearch}
                onChange={(e) => setNavSearch(e.target.value)}
                placeholder="Buscar módulo…"
                aria-label="Buscar módulo"
                className="h-8 w-full rounded-lg border border-border/80 bg-background/70 pr-2.5 pl-8 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
              />
            </div>
          </div>
        )}

        <nav className="min-h-0 flex-1 space-y-2 overflow-y-auto border-t border-border/70 px-2.5 py-2 [scrollbar-width:thin]" aria-label="Principal">
          {grouped.map(({ group, items }) => (
            <div key={group}>
              {!collapsed && (
                <p className="mb-1 px-2.5 text-[10px] font-semibold tracking-[0.09em] text-muted-foreground uppercase">
                  {group}
                </p>
              )}
              <div className="space-y-0.5">
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    title={collapsed ? item.label : undefined}
                    className={({ isActive }) =>
                      cn(
                        'group flex h-8 items-center rounded-lg text-[13px] font-semibold transition-colors',
                        collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5',
                        isActive
                          ? 'bg-secondary text-foreground'
                          : 'text-muted-foreground hover:bg-secondary/70 hover:text-foreground',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <item.icon
                          strokeWidth={1.75}
                          className={cn('size-4 shrink-0', isActive ? 'text-primary-text' : 'text-muted-foreground group-hover:text-foreground')}
                          aria-hidden
                        />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/*
          Account footer: one row (~60px) so the module list fits a laptop screen. Theme, install and password
          open in place above it, inside the sidebar (not a floating menu, so the install guide dialog survives).
        */}
        <div className="border-t border-border/70 p-2">
          {!collapsed && accountOpen && (
            <div id="cuenta-ajustes" className="mb-2 space-y-1 rounded-xl border border-border/80 bg-background/50 p-2">
              <ThemeToggle />
              <InstallAppButton variant="ghost" className="h-8 w-full justify-start rounded-lg px-2 text-xs" />
              {!isDemo && (
                <Button variant="ghost" size="sm" className="h-8 w-full justify-start rounded-lg px-2 text-xs" onClick={() => setChangingPassword(true)}>
                  <KeyRound strokeWidth={1.75} aria-hidden /> Cambiar contraseña
                </Button>
              )}
              <p className="flex items-center justify-center gap-1.5 pt-1 text-[10px] text-muted-foreground">
                <span>Con tecnología</span>
                <LlenappWordmark size="sm" className="text-foreground" />
              </p>
            </div>
          )}
          <div className={cn('flex items-center gap-1', collapsed && 'flex-col')}>
            <button
              type="button"
              onClick={() => (collapsed ? toggleCollapsed() : setAccountOpen((o) => !o))}
              aria-expanded={collapsed ? undefined : accountOpen}
              aria-controls={collapsed ? undefined : 'cuenta-ajustes'}
              title={collapsed ? (user?.full_name || 'Usuario') : 'Cuenta y ajustes'}
              className={cn('flex min-w-0 items-center gap-2 rounded-xl text-left transition-colors hover:bg-secondary/70', collapsed ? 'p-0.5' : 'flex-1 px-1.5 py-1.5')}
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-secondary text-xs font-extrabold text-foreground">
                {initials(user?.full_name)}
              </span>
              {!collapsed && (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold">{user?.full_name || 'Usuario'}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{roleLabel}</span>
                  </span>
                  <ChevronUp className={cn('size-4 shrink-0 text-muted-foreground transition-transform', !accountOpen && 'rotate-180')} aria-hidden />
                </>
              )}
            </button>
            <Button variant="ghost" size="icon-sm" className="size-8 shrink-0 text-muted-foreground" onClick={signOut} title="Salir" aria-label="Salir">
              <LogOut className="size-3.5" strokeWidth={1.75} aria-hidden />
            </Button>
          </div>
        </div>
      </aside>

      {/* Top bar (phone) */}
      <header className="sticky top-0 z-10 border-b bg-card safe-top md:hidden">
        <div className="flex h-14 items-center justify-between gap-2 px-5">
          <Logo name={companyName} className="min-w-0 flex-1" />
          <div className="max-w-36">
            <TenantSwitcher />
          </div>
          {hasPos && (
            <Button asChild size="sm" className="h-8 px-2.5 text-xs">
              <Link to="/pos">
                <ShoppingCart className="size-3.5" aria-hidden /> POS
              </Link>
            </Button>
          )}
          <Button variant="ghost" size="icon-sm" onClick={signOut} aria-label="Salir">
            <LogOut aria-hidden />
          </Button>
        </div>
      </header>

      <main className="min-w-0 flex-1 px-4 pt-5 pb-[calc(7.5rem+env(safe-area-inset-bottom))] md:px-8 md:pt-7 md:pb-12">
        <div className={cn('mx-auto w-full', isDashboard ? 'max-w-[120rem]' : 'max-w-6xl')}>
          {isDemo && <DemoBanner onExit={signOut} />}
          <LicenseBanner />
          <RealtimeOrdersNotifier />
          <Suspense fallback={<Skeleton className="h-64" />}>
            <Outlet />
          </Suspense>
        </div>
      </main>

      {/* Bottom tabs (phone): at most 4 destinations + "Más" */}
      <nav
        className="fixed inset-x-3 bottom-3 z-10 mb-[env(safe-area-inset-bottom)] grid gap-1 rounded-[18px] border bg-card p-1.5 shadow-e1 md:hidden"
        style={{ gridTemplateColumns: `repeat(${bottomNav.length}, minmax(0, 1fr))` }}
        aria-label="Principal"
      >
        {bottomNav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'flex h-13 flex-col items-center justify-center gap-1 rounded-[12px] text-[11px] font-semibold transition-colors',
                isActive ? 'bg-foreground text-background' : 'text-muted-foreground',
              )
            }
          >
            <item.icon className="size-4.5" aria-hidden />
            {item.label}
          </NavLink>
        ))}
      </nav>

      {changingPassword && <ChangePasswordDialog onClose={() => setChangingPassword(false)} />}
    </div>
  )
}

function moreHref(nav: NavItem[]) {
  const base = nav[0]?.to.split('/').slice(0, 2).join('/') || ''
  return `${base}/mas`
}

/** Phone-only list of every section + POS/Driver launchers. */
export function MorePage({ nav }: { nav: NavItem[] }) {
  const { membership, hasModule } = useAuth()
  const [changingPassword, setChangingPassword] = useState(false)
  const hasPos = hasModule('pos')
  const hasDelivery = hasModule('delivery')
  const hasWeb = hasModule('web_orders') && !!membership?.tenant_slug

  const groups: NavGroup[] = ['Operación', 'Planta', 'Dirección']
  const grouped = groups
    .map((g) => ({ group: g, items: nav.filter((i) => (i.group ?? 'Operación') === g) }))
    .filter((g) => g.items.length > 0)

  return (
    <>
      <PageHeader title="Menú completo" description="Todos los módulos y accesos operativos de tu planta." />

      {(hasPos || hasDelivery || hasWeb) && (
        <div className="mb-5 grid grid-cols-2 gap-2">
          {hasPos && (
            <Button asChild className="col-span-2 font-bold">
              <Link to="/pos">
                <ShoppingCart aria-hidden /> Abrir Punto de venta
              </Link>
            </Button>
          )}
          {hasDelivery && (
            <Button asChild variant="outline">
              <Link to="/reparto">
                <Truck aria-hidden /> Modo reparto
              </Link>
            </Button>
          )}
          {hasWeb && (
            <Button asChild variant="outline">
              <a href={portalUrl(membership!.tenant_slug)} target="_blank" rel="noreferrer">
                <ExternalLink aria-hidden /> Portal web
              </a>
            </Button>
          )}
        </div>
      )}

      <div className="space-y-4">
        {grouped.map(({ group, items }) => (
          <section key={group}>
            <p className="mb-1.5 px-1 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
              {group}
            </p>
            <ul className="divide-y overflow-hidden rounded-xl border bg-card">
              {items.map((item) => (
                <li key={item.to}>
                  <NavLink to={item.to} end={item.end} className="flex min-h-13 items-center gap-3 px-4 text-[15px] font-semibold transition-colors hover:bg-secondary">
                    <span className="flex size-8 items-center justify-center rounded-md border bg-background text-muted-foreground">
                      <item.icon className="size-4" aria-hidden />
                    </span>
                    <span className="flex-1">{item.label}</span>
                    <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
                  </NavLink>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {!isDemoMembership(membership) && <section>
          <p className="mb-1.5 px-1 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
            Cuenta
          </p>
          <ul className="divide-y overflow-hidden rounded-xl border bg-card">
            <li>
              <button type="button" onClick={() => setChangingPassword(true)} className="flex min-h-13 w-full items-center gap-3 px-4 text-left text-[15px] font-semibold transition-colors hover:bg-secondary">
                <span className="flex size-8 items-center justify-center rounded-md border bg-background text-muted-foreground">
                  <KeyRound className="size-4" aria-hidden />
                </span>
                Cambiar contraseña
              </button>
            </li>
          </ul>
        </section>}
      </div>

      <section className="mt-4 space-y-3 rounded-lg border bg-card p-4">
        <InstallAppButton className="w-full" />
        <div>
          <h2 className="mb-2 text-sm font-bold">Tema de la pantalla</h2>
          <ThemeToggle />
        </div>
        <p className="flex items-center justify-center gap-1.5 pt-2 text-xs text-muted-foreground">
          <span>Con tecnología</span>
          <LlenappWordmark size="sm" className="text-foreground" />
        </p>
      </section>
      {changingPassword && <ChangePasswordDialog onClose={() => setChangingPassword(false)} />}
    </>
  )
}

/** Top of every panel screen in the public demo plant: what this is, the POS PIN and the way out. */
function DemoBanner({ onExit }: { onExit: () => Promise<void> }) {
  const exit = async () => {
    await onExit()
    window.location.assign('/')
  }
  return (
    <div role="note" className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-primary px-4 py-3 text-sm text-primary-foreground sm:px-5">
      <p className="min-w-0 flex-1 leading-relaxed">
        <span className="font-bold">Estás en la planta de prueba.</span> Es LlenApp de verdad con datos de ejemplo: vende, cobra y despacha
        sin miedo, todo se reinicia cada noche. PIN del punto de venta:{' '}
        <span className="font-mono font-bold tracking-[0.15em]">{DEMO_SELLER_PIN}</span>.
      </p>
      <div className="flex shrink-0 gap-2">
        <a
          href={`https://wa.me/584127558246?text=${encodeURIComponent('Hola, probé la demo y quiero activar LlenApp para mi planta.')}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-9 items-center rounded-lg bg-white px-3.5 font-bold text-[#1F3BFF]"
        >
          Activar mi planta
        </a>
        <button type="button" onClick={() => void exit()} className="inline-flex h-9 items-center rounded-lg border border-white/40 px-3.5 font-semibold hover:bg-white/10">
          Salir de la demo
        </button>
      </div>
    </div>
  )
}

/** Shows payment reminder (owner only) or suspension notice at the top of the panel. */
function LicenseBanner() {
  const { membership } = useAuth()
  if (!membership || membership.license.status === 'active') return null

  if (membership.license.status === 'suspended') {
    const text =
      membership.role === 'owner'
        ? membership.license.message || 'Tu suscripción está vencida. Tus datos están seguros; al renovar vuelven a activarse todos los módulos.'
        : 'El servicio de esta empresa está pausado temporalmente. Consulta con el dueño.'
    return (
      <div role="alert" className="mb-6 flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive-muted px-4 py-3 text-sm text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
        <div>
          <p className="font-bold">Servicio suspendido</p>
          <p className="mt-0.5">{text}</p>
        </div>
      </div>
    )
  }

  if (membership.role !== 'owner') return null

  return (
    <div role="status" className="mb-6 flex items-start gap-3 rounded-lg border border-warning/30 bg-warning-muted px-4 py-3 text-sm text-warning">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>
        <p className="font-bold">
          Aviso de suscripción{membership.license.due ? ` · vence el ${formatDate(membership.license.due)}` : ''}
        </p>
        {membership.license.message && <p className="mt-0.5">{membership.license.message}</p>}
      </div>
    </div>
  )
}

/** Page title (Bricolage Grotesque 800, Brand Manual Page 6) with optional description and actions. */
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-2xl leading-8 font-extrabold tracking-tight md:text-[32px] md:leading-10">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}
