import { Navigate, Outlet, useLocation } from 'react-router'
import { FullPageLoading } from '@/components/FullPageLoading'
import { useAuth, type Role } from './context'

/** Sends signed-out users to the login page. */
export function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <FullPageLoading />
  if (status === 'signed-out') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }
  return <Outlet />
}

/** Allows only the given roles in the active company (UI guard; RLS is the real one). */
export function RequireRole({ roles }: { roles: Role[] }) {
  const { membership } = useAuth()
  if (!membership || !roles.includes(membership.role)) return <Navigate to="/" replace />
  return <Outlet />
}

export function RequirePlatformAdmin() {
  const { user } = useAuth()
  if (!user?.is_platform_admin) return <Navigate to="/" replace />
  return <Outlet />
}

/** Home route: each person lands on the screen that matches their role. */
export function HomeRedirect() {
  const { user, membership, error } = useAuth()

  if (error && !user?.is_platform_admin) return <Navigate to="/sin-acceso" replace />
  // The provider's own panel comes first; client companies are opened from it.
  if (user?.is_platform_admin) return <Navigate to="/plataforma" replace />
  if (membership?.role === 'owner' || membership?.role === 'admin') {
    return <Navigate to="/panel" replace />
  }
  if (membership?.role === 'seller' && membership.can_dispatch && membership.modules.includes('delivery')) {
    return <Navigate to="/reparto" replace />
  }
  if (membership?.role === 'seller' || membership?.role === 'station') {
    return <Navigate to="/pos" replace />
  }
  return <Navigate to="/sin-acceso" replace />
}
