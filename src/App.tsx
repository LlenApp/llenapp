import { lazy, Suspense, type ComponentType } from 'react'
import { createBrowserRouter, Link, Navigate, Outlet, RouterProvider, useParams, type RouteObject } from 'react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  ArrowLeft, BarChart3, Building2, ClipboardList, Contact, DollarSign, Droplets, FlaskConical, History, Home, Package, Receipt,
  Smartphone, Truck, Users, Vault,
} from 'lucide-react'
import { AuthProvider } from '@/auth/AuthProvider'
import { useAuth } from '@/auth/context'
import { HomeRedirect, RequireAuth, RequireRole } from '@/auth/guards'
import { AppShell, MorePage, type NavItem } from '@/components/AppShell'
import { FullPageLoading } from '@/components/FullPageLoading'
import { Skeleton } from '@/components/ui/skeleton'
import { ContextMenuGuard } from '@/components/ContextMenuGuard'
import { LoginPage } from '@/pages/LoginPage'
import { ResetPasswordPage } from '@/pages/ResetPasswordPage'
import { loadPosPage, usePosBootstrap } from '@/pages/pos/posBootstrap'
import { NoAccessPage, NotFoundPage } from '@/pages/StatusPages'

/**
 * Each screen is its own download: a customer opening the order portal on a
 * slow phone connection does not download the POS or the owner panel.
 */
function page<T extends Record<string, unknown>>(load: () => Promise<T>, name: keyof T) {
  return lazy(() =>
    load().then((m) => {
      const comp = m?.[name] as ComponentType | undefined
      if (!comp) {
        const key = 'llenapp:chunk-reload'
        const last = Number(sessionStorage.getItem(key) ?? '0')
        if (Date.now() - last > 10_000) {
          sessionStorage.setItem(key, String(Date.now()))
          window.location.reload()
        }
        throw new Error(`No se pudo cargar ${String(name)}. Recarga la página.`)
      }
      return { default: comp }
    }),
  )
}

const DemoEntry = page(() => import('@/pages/public/DemoEntry'), 'DemoEntry')
const LandingPage = page(() => import('@/pages/LandingPage'), 'LandingPage')
const TermsPage = page(() => import('@/pages/public/TermsPage'), 'TermsPage')
const PublicNotePage = page(() => import('@/pages/PublicNotePage'), 'PublicNotePage')
const OrderPortalPage = page(() => import('@/pages/public/OrderPortalPage'), 'OrderPortalPage')
const OrderTrackPage = page(() => import('@/pages/public/OrderTrackPage'), 'OrderTrackPage')
const DriverPage = page(() => import('@/pages/delivery/DriverPage'), 'DriverPage')
const PosPage = lazy(() => loadPosPage().then(({ PosPage }) => ({ default: PosPage })))

function panelPage<T extends Record<string, unknown>>(load: () => Promise<T>, name: keyof T) {
  const Screen = page(load, name)
  return function PanelScreen() {
    return (
      <Suspense fallback={<div role="status" aria-label="Cargando pantalla" className="space-y-4 py-4"><Skeleton className="h-7 w-40" /><Skeleton className="h-24 w-full" /></div>}>
        <Screen />
      </Suspense>
    )
  }
}

const AuditPage = panelPage(() => import('@/pages/panel/AuditPage'), 'AuditPage')
const CashPage = panelPage(() => import('@/pages/panel/CashPage'), 'CashPage')
const CompanyPage = panelPage(() => import('@/pages/panel/CompanyPage'), 'CompanyPage')
const CustomerDetailPage = panelPage(() => import('@/pages/panel/CustomersPage'), 'CustomerDetailPage')
const CustomersPage = panelPage(() => import('@/pages/panel/CustomersPage'), 'CustomersPage')
const DispatchPage = panelPage(() => import('@/pages/panel/DispatchPage'), 'DispatchPage')
const HomePage = panelPage(() => import('@/pages/panel/HomePage'), 'HomePage')
const ManifestPage = panelPage(() => import('@/pages/panel/ManifestPage'), 'ManifestPage')
const OrderDetailPage = panelPage(() => import('@/pages/panel/OrdersPage'), 'OrderDetailPage')
const OrdersPage = panelPage(() => import('@/pages/panel/OrdersPage'), 'OrdersPage')
const PaymentsPage = panelPage(() => import('@/pages/panel/PaymentsPage'), 'PaymentsPage')
const ProductsPage = panelPage(() => import('@/pages/panel/ProductsPage'), 'ProductsPage')
const QualityPage = panelPage(() => import('@/pages/panel/QualityPage'), 'QualityPage')
const RatePage = panelPage(() => import('@/pages/panel/RatePage'), 'RatePage')
const ReportsPage = panelPage(() => import('@/pages/panel/ReportsPage'), 'ReportsPage')
const SaleDetailPage = panelPage(() => import('@/pages/panel/SalesPage'), 'SaleDetailPage')
const SalesPage = panelPage(() => import('@/pages/panel/SalesPage'), 'SalesPage')
const TeamPage = panelPage(() => import('@/pages/panel/TeamPage'), 'TeamPage')
const WaterPage = panelPage(() => import('@/pages/panel/WaterPage'), 'WaterPage')

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
    mutations: { networkMode: 'always' },
  },
})

const RESERVED_SLUGS = new Set([
  'login', 'entrar', 'recuperar', 'panel', 'pos', 'reparto', 'calidad', 'v',
  'pedir', 'pedido', 'sin-acceso', 'plataforma', 'control', 'admin', 'api',
  'assets', 'precios', 'privacidad', 'terminos', 'soporte', 'demo',
])

/**
 * Root "/": signed-in staff go straight to their workspace; visitors see Llenapp's commercial page.
 * "/?landing" shows the commercial page to signed-in users too (to show it to a prospect).
 */
function RootEntry() {
  const { status } = useAuth()
  const forceLanding = new URLSearchParams(window.location.search).has('landing')
  // While loading, a plain screen in the landing's own color: never the panel skeleton,
  // which made the commercial page flash something else before appearing.
  const blank = <div className="min-h-svh bg-[#080D18]" aria-busy="true" />
  const landing = (
    <Suspense fallback={blank}>
      <LandingPage />
    </Suspense>
  )
  if (forceLanding) return landing
  if (status === 'loading') return blank
  if (status === 'signed-in') return <HomeRedirect />
  return landing
}

/** Keeps old printed QR codes (/pedir/agualivery) working seamlessly -> /agualivery. */
function LegacyPortalRedirect() {
  const { slug = '' } = useParams()
  return <Navigate to={`/${slug}`} replace />
}

/** Direct company portal: llenapp.com/agualivery */
function DirectPortalRoute() {
  const { slug = '' } = useParams()
  const normalized = slug.trim().toLowerCase()
  if (!/^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$/.test(normalized) || RESERVED_SLUGS.has(normalized)) {
    return <NotFoundPage />
  }
  return <OrderPortalPage key={normalized} />
}

/** Owner/admin sections, grouped and filtered by the modules the company has. */
function usePanelNav(): NavItem[] {
  const { hasModule } = useAuth()
  const items: (NavItem & { module?: string })[] = [
    { to: '/panel', label: 'Inicio', icon: Home, end: true, group: 'Operación' },
    { to: '/panel/ventas', label: 'Ventas', icon: Receipt, module: 'pos', group: 'Operación' },
    { to: '/panel/pedidos', label: 'Pedidos', icon: ClipboardList, module: 'delivery', group: 'Operación' },
    { to: '/panel/despacho', label: 'Despacho', icon: Truck, module: 'delivery', group: 'Operación' },
    { to: '/panel/caja', label: 'Caja', icon: Vault, module: 'cash', mobile: false, group: 'Operación' },
    { to: '/panel/pagos', label: 'Pago móvil', icon: Smartphone, module: 'pos', mobile: false, group: 'Operación' },
    { to: '/panel/agua', label: 'Agua', icon: Droplets, module: 'water_inventory', mobile: false, group: 'Planta' },
    { to: '/panel/productos', label: 'Productos', icon: Package, module: 'pos', mobile: false, group: 'Planta' },
    { to: '/panel/clientes', label: 'Clientes', icon: Contact, module: 'customers', mobile: false, group: 'Planta' },
    { to: '/panel/calidad', label: 'Calidad', icon: FlaskConical, module: 'quality', mobile: false, group: 'Planta' },
    { to: '/panel/tasa', label: 'Tasa BCV', icon: DollarSign, module: 'pos', mobile: false, group: 'Dirección' },
    { to: '/panel/reportes', label: 'Reportes', icon: BarChart3, module: 'reports', mobile: false, group: 'Dirección' },
    { to: '/panel/personal', label: 'Personal', icon: Users, mobile: false, group: 'Dirección' },
    { to: '/panel/empresa', label: 'Empresa', icon: Building2, mobile: false, group: 'Dirección' },
    { to: '/panel/auditoria', label: 'Auditoría', icon: History, mobile: false, group: 'Dirección' },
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
      <Link to="/entrar" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Volver
      </Link>
      <QualityPage />
    </main>
  )
}

function PosRoute() {
  const { membership } = useAuth()
  const bootstrap = usePosBootstrap(membership!.tenant_id)

  return (
    <Suspense fallback={<FullPageLoading />}>
      <PosPage bootstrap={bootstrap} />
    </Suspense>
  )
}

const appRoutes: RouteObject[] = [
  { path: '/', element: <RootEntry /> },
  { path: '/login', element: <LoginPage /> },
  { path: '/demo', element: <DemoEntry /> },
  { path: '/recuperar', element: <ResetPasswordPage /> },
  { path: '/v/:saleId', element: <PublicNotePage /> },
  { path: '/pedir/:slug', element: <LegacyPortalRedirect /> },
  { path: '/pedido/:orderId', element: <OrderTrackPage /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/entrar', element: <HomeRedirect /> },
      { path: '/sin-acceso', element: <NoAccessPage /> },
      {
        element: <RequireRole roles={['owner', 'admin']} />,
        children: [
          {
            path: '/panel',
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
          { path: '/pos', element: <RequireModule module="pos"><PosRoute /></RequireModule> },
          { path: '/reparto', element: <DriverPage /> },
          { path: '/calidad', element: <RequireModule module="quality"><StaffQuality /></RequireModule> },
        ],
      },
    ],
  },
  { path: '/:slug', element: <DirectPortalRoute /> },
  { path: '*', element: <NotFoundPage /> },
]

const router = createBrowserRouter([
  { path: '/terminos', element: <TermsPage /> },
  { element: <AuthProvider><Outlet /></AuthProvider>, children: appRoutes },
])

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ContextMenuGuard />
      <Suspense fallback={<FullPageLoading />}>
        <RouterProvider router={router} />
      </Suspense>
    </QueryClientProvider>
  )
}
