import { createBrowserRouter, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BarChart3, Building2, Contact, FlaskConical, DollarSign, Droplets, History, Home, Package, Receipt, Smartphone, Truck, Users, Vault } from 'lucide-react'
import { AuthProvider } from '@/auth/AuthProvider'
import { useAuth } from '@/auth/context'
import { HomeRedirect, RequireAuth, RequirePlatformAdmin, RequireRole } from '@/auth/guards'
import { AppShell, MorePage, type NavItem } from '@/components/AppShell'
import { LoginPage } from '@/pages/LoginPage'
import { PublicNotePage } from '@/pages/PublicNotePage'
import { OrderPortalPage } from '@/pages/public/OrderPortalPage'
import { OrderTrackPage } from '@/pages/public/OrderTrackPage'
import { DriverPage } from '@/pages/delivery/DriverPage'
import { CustomersPage } from '@/pages/panel/CustomersPage'
import { DispatchPage } from '@/pages/panel/DispatchPage'
import { ManifestPage } from '@/pages/panel/ManifestPage'
import { QualityPage } from '@/pages/panel/QualityPage'
import { Link } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { NoAccessPage, NotFoundPage } from '@/pages/StatusPages'
import { AuditPage } from '@/pages/panel/AuditPage'
import { CashPage } from '@/pages/panel/CashPage'
import { CompanyPage } from '@/pages/panel/CompanyPage'
import { PaymentsPage } from '@/pages/panel/PaymentsPage'
import { ReportsPage } from '@/pages/panel/ReportsPage'
import { HomePage } from '@/pages/panel/HomePage'
import { ProductsPage } from '@/pages/panel/ProductsPage'
import { RatePage } from '@/pages/panel/RatePage'
import { SaleDetailPage, SalesPage } from '@/pages/panel/SalesPage'
import { TeamPage } from '@/pages/panel/TeamPage'
import { WaterPage } from '@/pages/panel/WaterPage'
import { PosPage } from '@/pages/pos/PosPage'
import { TenantsPage } from '@/pages/platform/TenantsPage'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
})

/** Owner/admin sections, filtered by the modules the company has. */
function usePanelNav(): NavItem[] {
  const { hasModule } = useAuth()
  const items: (NavItem & { module?: string })[] = [
    { to: '/panel', label: 'Inicio', icon: Home, end: true },
    { to: '/panel/ventas', label: 'Ventas', icon: Receipt, module: 'pos' },
    { to: '/panel/despacho', label: 'Despacho', icon: Truck, module: 'delivery' },
    { to: '/panel/caja', label: 'Caja', icon: Vault, module: 'cash' },
    { to: '/panel/agua', label: 'Agua', icon: Droplets, module: 'water_inventory', mobile: false },
    { to: '/panel/clientes', label: 'Clientes', icon: Contact, module: 'customers', mobile: false },
    { to: '/panel/calidad', label: 'Calidad', icon: FlaskConical, module: 'quality', mobile: false },
    { to: '/panel/pagos', label: 'Pago móvil', icon: Smartphone, module: 'pos', mobile: false },
    { to: '/panel/reportes', label: 'Reportes', icon: BarChart3, module: 'reports', mobile: false },
    { to: '/panel/productos', label: 'Productos', icon: Package, module: 'pos', mobile: false },
    { to: '/panel/tasa', label: 'Tasa', icon: DollarSign, module: 'pos', mobile: false },
    { to: '/panel/personal', label: 'Personal', icon: Users, mobile: false },
    { to: '/panel/auditoria', label: 'Auditoría', icon: History, mobile: false },
    { to: '/panel/empresa', label: 'Empresa', icon: Building2, mobile: false },
  ]
  return items.filter((i) => !i.module || hasModule(i.module))
}

function PanelLayout() {
  return <AppShell nav={usePanelNav()} />
}

function PanelMore() {
  return <MorePage nav={usePanelNav()} />
}

/** Module guard for routes (RLS enforces it again on the server). */
function RequireModule({ module, children }: { module: string; children: React.ReactNode }) {
  const { hasModule } = useAuth()
  return hasModule(module) ? children : <NotFoundPage />
}

/** Quality screen for plant staff (outside the owner panel). */
function StaffQuality() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-5">
      <Link to="/" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Volver
      </Link>
      <QualityPage />
    </main>
  )
}

const platformNav: NavItem[] = [{ to: '/plataforma', label: 'Empresas', icon: Building2, end: true }]

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/v/:saleId', element: <PublicNotePage /> },
  { path: '/pedir/:slug', element: <OrderPortalPage /> },
  { path: '/pedido/:orderId', element: <OrderTrackPage /> },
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
            element: <PanelLayout />,
            children: [
              { index: true, element: <HomePage /> },
              { path: 'ventas', element: <RequireModule module="pos"><SalesPage /></RequireModule> },
              { path: 'ventas/:saleId', element: <RequireModule module="pos"><SaleDetailPage /></RequireModule> },
              { path: 'agua', element: <RequireModule module="water_inventory"><WaterPage /></RequireModule> },
              { path: 'productos', element: <RequireModule module="pos"><ProductsPage /></RequireModule> },
              { path: 'caja', element: <RequireModule module="cash"><CashPage /></RequireModule> },
              { path: 'pagos', element: <RequireModule module="pos"><PaymentsPage /></RequireModule> },
              { path: 'reportes', element: <RequireModule module="reports"><ReportsPage /></RequireModule> },
              { path: 'auditoria', element: <AuditPage /> },
              { path: 'despacho', element: <RequireModule module="delivery"><DispatchPage /></RequireModule> },
              { path: 'despacho/manifiesto', element: <RequireModule module="delivery"><ManifestPage /></RequireModule> },
              { path: 'clientes', element: <RequireModule module="customers"><CustomersPage /></RequireModule> },
              { path: 'calidad', element: <RequireModule module="quality"><QualityPage /></RequireModule> },
              { path: 'tasa', element: <RequireModule module="pos"><RatePage /></RequireModule> },
              { path: 'personal', element: <TeamPage /> },
              { path: 'empresa', element: <CompanyPage /> },
              { path: 'mas', element: <PanelMore /> },
            ],
          },
        ],
      },
      {
        element: <RequireRole roles={['owner', 'admin', 'seller', 'station']} />,
        children: [
          { path: 'pos', element: <RequireModule module="pos"><PosPage /></RequireModule> },
          { path: 'reparto', element: <DriverPage /> },
          { path: 'calidad', element: <RequireModule module="quality"><StaffQuality /></RequireModule> },
        ],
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
