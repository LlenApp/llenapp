import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet } from 'react-router'
import type { LucideIcon } from 'lucide-react'
import { AlertTriangle, ChevronRight, ExternalLink, KeyRound, LogOut, Menu, ShoppingCart, Truck } from 'lucide-react'
import { useAuth, ROLE_LABELS } from '@/auth/context'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { LlenappWordmark, Logo } from '@/components/Logo'
import { TenantSwitcher } from '@/components/TenantSwitcher'
import { ChangePasswordDialog } from '@/components/ChangePasswordDialog'
import { InstallAppButton } from '@/components/InstallAppButton'
import { RealtimeOrdersNotifier } from '@/components/RealtimeOrdersNotifier'
import { ThemeToggle } from '@/components/ThemeToggle'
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
 * - Surfaces: Tinta #14161A background, #1B1E24 cards, #2B2F37 1px borders, zero dark shadows.
 * - Color discipline: zero rainbow icons; blue (#2F7DFF / #1553D6) is reserved for primary action ("Punto de venta") & liquid fills.
 * - Page 9 Rule 3: Plant identity signs at the top; LlenApp signs subtly at the foot.
 */
export function AppShell({ nav, title }: { nav: NavItem[]; title?: string }) {
  const { user, membership, signOut, hasModule } = useAuth()
  const companyName = title ?? membership?.tenant_name
  const roleLabel = membership ? ROLE_LABELS[membership.role] : 'Equipo'
  const [changingPassword, setChangingPassword] = useState(false)

  useEffect(() => {
    document.title = companyName ? `${companyName} · Panel | LlenApp` : 'Panel · LlenApp'
  }, [companyName])

  const hasPos = hasModule('pos')
  const hasDelivery = hasModule('delivery')
  const hasWeb = hasModule('web_orders') && !!membership?.tenant_slug

  const mobileNav = nav.filter((i) => i.mobile !== false)
  const overflow = nav.length > mobileNav.length
  const bottomNav: NavItem[] = overflow ? [...mobileNav, { to: moreHref(nav), label: 'Más', icon: Menu }] : mobileNav

  const groups: NavGroup[] = ['Operación', 'Planta', 'Dirección']
  const grouped = groups
    .map((g) => ({ group: g, items: nav.filter((i) => (i.group ?? 'Operación') === g) }))
    .filter((g) => g.items.length > 0)

  return (
    <div className="min-h-svh md:flex">
      {/* Sidebar (tablet / desktop) */}
      <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col border-r bg-card safe-top md:flex">
        <div className="flex h-16 items-center justify-between gap-2 px-4 pt-2">
          <Logo name={companyName} className="min-w-0 flex-1" />
          {hasWeb && (
            <a
              href={portalUrl(membership!.tenant_slug)}
              target="_blank"
              rel="noreferrer"
              title="Abrir portal público de pedidos"
              aria-label="Abrir portal público de pedidos"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <ExternalLink className="size-3.5" aria-hidden />
            </a>
          )}
        </div>

        <div className="px-4 pb-2 empty:hidden">
          <TenantSwitcher />
        </div>

        {/* Direct operational launchers (/pos & /reparto) */}
        {(hasPos || hasDelivery) && (
          <div className={cn('grid gap-1.5 px-4 pb-3', hasPos && hasDelivery ? 'grid-cols-[1fr_auto]' : 'grid-cols-1')}>
            {hasPos && (
              <Button asChild size="sm" className="justify-center font-bold">
                <Link to="/pos">
                  <ShoppingCart aria-hidden /> Punto de venta
                </Link>
              </Button>
            )}
            {hasDelivery && (
              <Button asChild size="sm" variant="outline" title="Abrir vista de repartidor">
                <Link to="/reparto">
                  <Truck aria-hidden />
                  {!hasPos && 'Modo reparto'}
                </Link>
              </Button>
            )}
          </div>
        )}

        <nav className="flex-1 space-y-4 overflow-y-auto border-t px-3 py-3 [scrollbar-width:thin]" aria-label="Principal">
          {grouped.map(({ group, items }) => (
            <div key={group}>
              <p className="mb-1 px-2.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                {group}
              </p>
              <div className="space-y-0.5">
                {items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      cn(
                        'group flex h-9.5 items-center gap-2.5 rounded-md px-2.5 text-[13.5px] font-semibold transition-colors',
                        isActive
                          ? 'bg-foreground text-background'
                          : 'text-foreground/90 hover:bg-secondary hover:text-foreground',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <item.icon
                          className={cn('size-4 shrink-0', isActive ? 'text-background' : 'text-muted-foreground group-hover:text-foreground')}
                          aria-hidden
                        />
                        <span className="truncate">{item.label}</span>
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="space-y-2 border-t p-3.5">
          <InstallAppButton className="w-full" size="sm" />
          <ThemeToggle />
          <div className="rounded-md border bg-background/50 p-2.5">
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full border bg-secondary text-xs font-extrabold text-foreground">
                {initials(user?.full_name)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold">{user?.full_name || 'Usuario'}</p>
                <p className="text-[11px] text-muted-foreground">{roleLabel}</p>
              </div>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1">
              <Button variant="ghost" size="sm" className="h-8 justify-start px-2 text-xs" onClick={() => setChangingPassword(true)}>
                <KeyRound aria-hidden /> Clave
              </Button>
              <Button variant="ghost" size="sm" className="h-8 justify-start px-2 text-xs" onClick={signOut}>
                <LogOut aria-hidden /> Salir
              </Button>
            </div>
          </div>

          {/* Page 9 Rule 3: LlenApp signature at the foot */}
          <div className="flex items-center justify-center gap-1.5 pt-0.5 text-[11px] text-muted-foreground">
            <span>Con tecnología</span>
            <LlenappWordmark size="sm" className="text-foreground" />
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
        <div className="mx-auto max-w-6xl">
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

        <section>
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
        </section>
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
