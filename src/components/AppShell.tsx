import { Suspense, useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import type { LucideIcon } from 'lucide-react'
import { KeyRound, LogOut, Menu } from 'lucide-react'
import { useAuth, ROLE_LABELS } from '@/auth/context'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Logo } from '@/components/Logo'
import { TenantSwitcher } from '@/components/TenantSwitcher'
import { ChangePasswordDialog } from '@/components/ChangePasswordDialog'
import { cn } from '@/lib/utils'

export type NavItem = {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
  /** Shown in the phone bottom bar; the rest go under "Más". */
  mobile?: boolean
}

/**
 * Layout for the owner panel and the platform panel.
 * Phone first: bottom tab bar on small screens, sidebar from md up.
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
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-r bg-card md:flex">
        <div className="flex h-14 items-center border-b px-4">
          <Logo name={companyName} />
        </div>
        <div className="border-b px-3 py-2 empty:hidden">
          <TenantSwitcher />
        </div>
        <nav className="flex-1 space-y-0.5 p-2" aria-label="Principal">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground',
                  isActive && 'bg-accent font-medium text-accent-foreground hover:bg-accent hover:text-accent-foreground',
                )
              }
            >
              <item.icon className="size-4" aria-hidden />
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t p-3">
          <div className="mb-2 px-1">
            <p className="truncate text-sm font-medium">{user?.full_name || 'Usuario'}</p>
            <p className="text-xs text-muted-foreground">{roleLabel}</p>
          </div>
          <Button variant="ghost" size="sm" className="w-full justify-start" onClick={() => setChangingPassword(true)}>
            <KeyRound aria-hidden />
            Cambiar contraseña
          </Button>
          <Button variant="ghost" size="sm" className="w-full justify-start" onClick={signOut}>
            <LogOut aria-hidden />
            Salir
          </Button>
        </div>
      </aside>

      {/* Top bar (phone) */}
      <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-2 border-b bg-card px-4 md:hidden">
        <Logo name={companyName} />
        <div className="ml-auto max-w-40">
          <TenantSwitcher />
        </div>
        <Button variant="ghost" size="icon-sm" onClick={signOut} aria-label="Salir">
          <LogOut aria-hidden />
        </Button>
      </header>

      <main className="min-w-0 flex-1 px-4 pt-5 pb-24 md:px-8 md:pt-8 md:pb-10">
        <div className="mx-auto max-w-5xl">
          <Suspense fallback={<Skeleton className="h-64" />}>
            <Outlet />
          </Suspense>
        </div>
      </main>

      {/* Bottom tabs (phone) */}
      <nav
        className="fixed inset-x-0 bottom-0 z-10 grid border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden"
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
                'flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] text-muted-foreground',
                isActive && 'font-medium text-primary',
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
      <ul className="divide-y rounded-lg border bg-card">
        {nav.map((item) => (
          <li key={item.to}>
            <NavLink to={item.to} end={item.end} className="flex items-center gap-3 px-4 py-3 text-sm">
              <item.icon className="size-4 text-muted-foreground" aria-hidden />
              {item.label}
            </NavLink>
          </li>
        ))}
        <li>
          <button type="button" onClick={() => setChangingPassword(true)} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm">
            <KeyRound className="size-4 text-muted-foreground" aria-hidden />
            Cambiar contraseña
          </button>
        </li>
      </ul>
      {changingPassword && <ChangePasswordDialog onClose={() => setChangingPassword(false)} />}
    </>
  )
}

export function PageHeader({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
    </div>
  )
}
