import { createBrowserRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Building2, Home, Users } from 'lucide-react'
import { AuthProvider } from '@/auth/AuthProvider'
import { HomeRedirect, RequireAuth, RequirePlatformAdmin, RequireRole } from '@/auth/guards'
import { AppShell, type NavItem } from '@/components/AppShell'
import { LoginPage } from '@/pages/LoginPage'
import { NoAccessPage, NotFoundPage } from '@/pages/StatusPages'
import { CompanyPage } from '@/pages/panel/CompanyPage'
import { HomePage } from '@/pages/panel/HomePage'
import { TeamPage } from '@/pages/panel/TeamPage'
import { PosPage } from '@/pages/pos/PosPage'
import { TenantsPage } from '@/pages/platform/TenantsPage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
})

const panelNav: NavItem[] = [
  { to: '/panel', label: 'Inicio', icon: Home, end: true },
  { to: '/panel/personal', label: 'Personal', icon: Users },
  { to: '/panel/empresa', label: 'Empresa', icon: Building2 },
]

const platformNav: NavItem[] = [{ to: '/plataforma', label: 'Empresas', icon: Building2, end: true }]

const router = createBrowserRouter([
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/',
    element: <RequireAuth />,
    children: [
      { index: true, element: <HomeRedirect /> },
      { path: 'sin-acceso', element: <NoAccessPage /> },
      {
        element: <RequireRole roles={['owner', 'admin']} />,
        children: [
          {
            path: 'panel',
            element: <AppShell nav={panelNav} />,
            children: [
              { index: true, element: <HomePage /> },
              { path: 'personal', element: <TeamPage /> },
              { path: 'empresa', element: <CompanyPage /> },
            ],
          },
        ],
      },
      {
        element: <RequireRole roles={['owner', 'admin', 'seller']} />,
        children: [{ path: 'pos', element: <PosPage /> }],
      },
      {
        element: <RequirePlatformAdmin />,
        children: [
          {
            path: 'plataforma',
            element: <AppShell nav={platformNav} title="Plataforma" />,
            children: [{ index: true, element: <TenantsPage /> }],
          },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
])

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  )
}
