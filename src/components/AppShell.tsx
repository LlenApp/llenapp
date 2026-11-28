import { Suspense, useState, type ReactNode } from 'react'
import { NavLink, Outlet } from 'react-router'
import type { LucideIcon } from 'lucide-react'
import { AlertTriangle, ChevronRight, KeyRound, LogOut, Menu } from 'lucide-react'
import { useAuth, ROLE_LABELS } from '@/auth/context'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Logo } from '@/components/Logo'
import { TenantSwitcher } from '@/components/TenantSwitcher'
import { ChangePasswordDialog } from '@/components/ChangePasswordDialog'
import { InstallAppButton } from '@/components/InstallAppButton'
import { RealtimeOrdersNotifier } from '@/components/RealtimeOrdersNotifier'
import { ThemeToggle } from '@/components/ThemeToggle'
import { formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'

/** Module color: identifies a section (icon, chip, highlighted card). Never text or status. */
export type ModuleTone = 'ventas' | 'pedidos' | 'inventario' | 'clientes' | 'caja'

export const TONE_TEXT: Record<ModuleTone, string> = {
  ventas: 'text-mod-ventas',
  pedidos: 'text-mod-pedidos',
  inventario: 'text-mod-inventario',
  clientes: 'text-mod-clientes',
  caja: 'text-mod-caja',
}
export const TONE_SOFT: Record<ModuleTone, string> = {
  ventas: 'bg-mod-ventas-soft text-mod-ventas',
  pedidos: 'bg-mod-pedidos-soft text-mod-pedidos',
  inventario: 'bg-mod-inventario-soft text-mod-inventario',
  clientes: 'bg-mod-clientes-soft text-mod-clientes',
  caja: 'bg-mod-caja-soft text-mod-caja',
}

export type NavItem = {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
  /** Shown in the phone bottom bar; the rest go under "Más". */
  mobile?: boolean
  tone?: ModuleTone
}

function initials(name: string | null | undefined) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? 'U') + (parts[1]?.[0] ?? '')).toUpperCase()
}

/**
 * Layout for the owner panel and the platform panel.
 * Phone first: top bar + bottom tab bar under 768 px, fixed 248 px sidebar from md up.
 */
export function AppShell({ nav, title }: { nav: NavItem[]; title?: string }) {
  const { user, membership, signOut } = useAuth()
  const companyName = title ?? membership?.tenant_name
  const roleLabel = membership ? ROLE_LABELS[membership.role] : 'Plataforma'
  const [changingPassword, setChangingPassword] = useState(false)
  const mobileNav = nav.filter((i) => i.mobile !== false)
  const overflow = nav.length > mobileNav.length
  const bottomNav: NavItem[] = overflow ? [...mobileNav, { to: moreHref(nav), label: 'Más', icon: Menu }] : mobileNav

  return (
    <div className="min-h-svh md:flex">
      {/* Sidebar (tablet / desktop) */}
      <aside className="sticky top-0 hidden h-svh w-62 shrink-0 flex-col border-r bg-card md:flex">
        <div className="flex h-18 items-center px-5">
          <Logo name={companyName} />
        </div>
        <div className="px-4 pb-2 empty:hidden">
          <TenantSwitcher />
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-4 py-2 [scrollbar-width:thin]" aria-label="Principal">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'group flex h-11 items-center gap-3 rounded-md px-3.5 text-sm font-bold text-foreground transition-colors hover:bg-secondary',
                  isActive && 'bg-foreground text-background hover:bg-foreground',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <item.icon className={cn('size-4.5', isActive ? 'text-background' : item.tone ? TONE_TEXT[item.tone] : 'text-muted-foreground')} aria-hidden />
                  {item.label}
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-2.5 p-4">
          <InstallAppButton className="w-full" />
          <ThemeToggle />
          <div className="rounded-lg border p-3">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-mod-inventario-soft text-[13px] font-extrabold text-mod-inventario">
                {initials(user?.full_name)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold">{user?.full_name || 'Usuario'}</p>
                <p className="text-xs text-muted-foreground">{roleLabel}</p>
              </div>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1">
              <Button variant="ghost" size="sm" className="justify-start px-2" onClick={() => setChangingPassword(true)}>
                <KeyRound aria-hidden /> Clave
              </Button>
              <Button variant="ghost" size="sm" className="justify-start px-2" onClick={signOut}>
                <LogOut aria-hidden /> Salir
              </Button>
            </div>
          </div>
        </div>
      </aside>

      {/* Top bar (phone) */}
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-2 border-b bg-card px-4 md:hidden">
        <Logo name={companyName} />
        <div className="ml-auto max-w-40">
          <TenantSwitcher />
        </div>
        <Button variant="ghost" size="icon" onClick={signOut} aria-label="Salir">
          <LogOut aria-hidden />
        </Button>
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
        className="fixed inset-x-2 bottom-2 z-10 grid gap-1 rounded-[20px] border bg-card p-1.5 shadow-e2 mb-[env(safe-area-inset-bottom)] md:hidden"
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
                'flex h-14 flex-col items-center justify-center gap-1 rounded-[14px] text-[11px] font-bold text-muted-foreground',
                isActive && 'bg-accent text-accent-foreground',
              )
            }
          >
            <item.icon className="size-5" aria-hidden />
            {item.label}
          </NavLink>
        ))}
      </nav>

      {changingPassword && <ChangePasswordDialog onClose={() => setChangingPassword(false)} />}
    </div>
  )
}

function moreHref(nav: NavItem[]) {
  // "/panel/..." -> "/panel/mas"
  const base = nav[0]?.to.split('/').slice(0, 2).join('/') || ''
  return `${base}/mas`
}

/** Phone-only list of every section (for the items that do not fit the bottom bar). */
export function MorePage({ nav }: { nav: NavItem[] }) {
  const [changingPassword, setChangingPassword] = useState(false)
  return (
    <>
      <PageHeader title="Más" />
      <ul className="divide-y divide-border-subtle overflow-hidden rounded-lg border bg-card">
        {nav.map((item) => (
          <li key={item.to}>
            <NavLink to={item.to} end={item.end} className="flex min-h-14 items-center gap-3 px-4 text-[15px] font-semibold hover:bg-secondary">
              <span className={cn('flex size-9 items-center justify-center rounded-md', item.tone ? TONE_SOFT[item.tone] : 'bg-secondary text-muted-foreground')}>
                <item.icon className="size-4.5" aria-hidden />
              </span>
              <span className="flex-1">{item.label}</span>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            </NavLink>
          </li>
        ))}
        <li>
          <button type="button" onClick={() => setChangingPassword(true)} className="flex min-h-14 w-full items-center gap-3 px-4 text-left text-[15px] font-semibold hover:bg-secondary">
            <span className="flex size-9 items-center justify-center rounded-md bg-secondary text-muted-foreground"><KeyRound className="size-4.5" aria-hidden /></span>
            Cambiar contraseña
          </button>
        </li>
      </ul>
      <section className="mt-4 space-y-3 rounded-lg border bg-card p-4">
        <InstallAppButton className="w-full" />
        <div>
          <h2 className="mb-2 text-sm font-bold">Tema de la pantalla</h2>
          <ThemeToggle />
        </div>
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
    <div role="status" className="mb-6 flex items-start gap-3 rounded-lg bg-warning-muted px-4 py-3 text-sm text-warning">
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

/** Page title (H1 28/36 800, phone 24) with optional description and actions on the right. */
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl leading-8 font-extrabold tracking-tight md:text-[28px] md:leading-9">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}
