import { lazy, Suspense, type ComponentType } from 'react'
import { createBrowserRouter, Link, RouterProvider } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  ArrowLeft, BarChart3, Building2, ClipboardList, Contact, DollarSign, Droplets, FlaskConical, History, Home, Package, Receipt,
  Smartphone, Truck, Users, Vault,
} from 'lucide-react'
import { AuthProvider } from '@/auth/AuthProvider'
import { useAuth } from '@/auth/context'
import { HomeRedirect, RequireAuth, RequirePlatformAdmin, RequireRole } from '@/auth/guards'
import { AppShell, MorePage, type NavItem } from '@/components/AppShell'
import { FullPageLoading } from '@/components/FullPageLoading'
import { OfflineBanner } from '@/components/OfflineBanner'
import { LoginPage } from '@/pages/LoginPage'
import { NoAccessPage, NotFoundPage } from '@/pages/StatusPages'

/**
 * Each screen is its own download: a customer opening the order portal on a
 * slow phone connection does not download the POS or the owner panel.
 */
function page<T extends Record<string, unknown>>(load: () => Promise<T>, name: keyof T) {
  return lazy(() => load().then((m) => ({ default: m[name] as ComponentType })))
}

const PublicNotePage = page(() => import('@/pages/PublicNotePage'), 'PublicNotePage')
const OrderPortalPage = page(() => import('@/pages/public/OrderPortalPage'), 'OrderPortalPage')
const OrderTrackPage = page(() => import('@/pages/public/OrderTrackPage'), 'OrderTrackPage')
const DriverPage = page(() => import('@/pages/delivery/DriverPage'), 'DriverPage')
const CustomersPage = page(() => import('@/pages/panel/CustomersPage'), 'CustomersPage')
const CustomerDetailPage = page(() => import('@/pages/panel/CustomersPage'), 'CustomerDetailPage')
const OrdersPage = page(() => import('@/pages/panel/OrdersPage'), 'OrdersPage')
const OrderDetailPage = page(() => import('@/pages/panel/OrdersPage'), 'OrderDetailPage')
const DispatchPage = page(() => import('@/pages/panel/DispatchPage'), 'DispatchPage')
const ManifestPage = page(() => import('@/pages/panel/ManifestPage'), 'ManifestPage')
const QualityPage = page(() => import('@/pages/panel/QualityPage'), 'QualityPage')
const AuditPage = page(() => import('@/pages/panel/AuditPage'), 'AuditPage')
const CashPage = page(() => import('@/pages/panel/CashPage'), 'CashPage')
const CompanyPage = page(() => import('@/pages/panel/CompanyPage'), 'CompanyPage')
const PaymentsPage = page(() => import('@/pages/panel/PaymentsPage'), 'PaymentsPage')
const ReportsPage = page(() => import('@/pages/panel/ReportsPage'), 'ReportsPage')
const HomePage = page(() => import('@/pages/panel/HomePage'), 'HomePage')
const ProductsPage = page(() => import('@/pages/panel/ProductsPage'), 'ProductsPage')
const RatePage = page(() => import('@/pages/panel/RatePage'), 'RatePage')
const SalesPage = page(() => import('@/pages/panel/SalesPage'), 'SalesPage')
const SaleDetailPage = page(() => import('@/pages/panel/SalesPage'), 'SaleDetailPage')
const TeamPage = page(() => import('@/pages/panel/TeamPage'), 'TeamPage')
const WaterPage = page(() => import('@/pages/panel/WaterPage'), 'WaterPage')
const PosPage = page(() => import('@/pages/pos/PosPage'), 'PosPage')
const TenantsPage = page(() => import('@/pages/platform/TenantsPage'), 'TenantsPage')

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
    { to: '/panel/ventas', label: 'Ventas', icon: Receipt, module: 'pos', tone: 'ventas' },
    { to: '/panel/pedidos', label: 'Pedidos', icon: ClipboardList, module: 'delivery', tone: 'pedidos' },
    { to: '/panel/despacho', label: 'Despacho', icon: Truck, module: 'delivery', tone: 'pedidos' },
    { to: '/panel/caja', label: 'Caja', icon: Vault, module: 'cash', mobile: false, tone: 'caja' },
    { to: '/panel/agua', label: 'Agua', icon: Droplets, module: 'water_inventory', mobile: false, tone: 'inventario' },
    { to: '/panel/clientes', label: 'Clientes', icon: Contact, module: 'customers', mobile: false, tone: 'clientes' },
    { to: '/panel/calidad', label: 'Calidad', icon: FlaskConical, module: 'quality', mobile: false },
    { to: '/panel/pagos', label: 'Pago móvil', icon: Smartphone, module: 'pos', mobile: false, tone: 'caja' },
    { to: '/panel/reportes', label: 'Reportes', icon: BarChart3, module: 'reports', mobile: false },
    { to: '/panel/productos', label: 'Productos', icon: Package, module: 'pos', mobile: false, tone: 'inventario' },
    { to: '/panel/tasa', label: 'Tasa', icon: DollarSign, module: 'pos', mobile: false, tone: 'caja' },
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
              { path: 'pedidos', element: <RequireModule module="delivery"><OrdersPage /></RequireModule> },
              { path: 'pedidos/:orderId', element: <RequireModule module="delivery"><OrderDetailPage /></RequireModule> },
              { path: 'clientes', element: <RequireModule module="customers"><CustomersPage /></RequireModule> },
              { path: 'clientes/:customerId', element: <RequireModule module="customers"><CustomerDetailPage /></RequireModule> },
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
        <OfflineBanner />
        <Suspense fallback={<FullPageLoading />}>
          <RouterProvider router={router} />
        </Suspense>
      </AuthProvider>
    </QueryClientProvider>
  )
}
