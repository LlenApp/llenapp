import { useEffect } from 'react'
import { Link } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, Plus, ShoppingCart } from 'lucide-react'
import { useAuth, ROLE_LABELS } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { portalUrl } from '@/lib/orders'
import { supabase } from '@/lib/supabase'
import { homeSchema } from './homeSdui'
import { SDUIRenderer } from './SDUIRenderer'
import { loadPosPage, posBootstrapOptions } from '@/pages/pos/posBootstrap'

export function HomePage() {
  const { user, membership, hasModule } = useAuth()
  const tenantId = membership!.tenant_id
  const queryClient = useQueryClient()
  const pos = hasModule('pos')
  const delivery = hasModule('delivery')
  const webOrders = hasModule('web_orders')
  const home = useQuery({
    queryKey: ['panel-home-sdui', tenantId, user?.user_id, membership?.role, membership?.modules],
    refetchInterval: 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('get_panel_home_sdui', { p_tenant_id: tenantId }).abortSignal(signal)
      if (error) throw error
      return homeSchema.parse(data)
    },
  })
  const firstName = user?.full_name?.split(' ')[0]

  useEffect(() => {
    if (!pos || !home.isSuccess || !('requestIdleCallback' in window)) return
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    if (connection?.saveData) return

    // Warm only code after the dashboard paints. Data is fetched on user intent.
    let idle: number | undefined
    const frame = window.requestAnimationFrame(() => {
      idle = window.requestIdleCallback(() => { void loadPosPage().catch(() => undefined) })
    })
    return () => {
      window.cancelAnimationFrame(frame)
      if (idle !== undefined) window.cancelIdleCallback(idle)
    }
  }, [home.isSuccess, pos])

  function preparePos() {
    void loadPosPage().catch(() => undefined)
    void queryClient.prefetchQuery(posBootstrapOptions(tenantId))
  }

  return (
    <>
      <PageHeader
        title={firstName ? `Hola, ${firstName}` : 'Inicio'}
        description={`${membership!.tenant_name} · ${ROLE_LABELS[membership!.role]}`}
        actions={
          <>
            {webOrders && (
              <Button asChild variant="outline" size="sm">
                <a href={portalUrl(membership!.tenant_slug)} target="_blank" rel="noreferrer">
                  <ExternalLink aria-hidden /> Portal de pedidos
                </a>
              </Button>
            )}
            {delivery && (
              <Button asChild variant="outline" size="sm">
                <Link to="/panel/pedidos">
                  <Plus aria-hidden /> Pedidos
                </Link>
              </Button>
            )}
            {pos && (
              <Button asChild size="sm">
                <Link to="/pos" onPointerEnter={preparePos} onPointerDown={preparePos} onFocus={preparePos}>
                  <ShoppingCart aria-hidden /> Vender en POS
                </Link>
              </Button>
            )}
          </>
        }
      />

      {home.isPending && <div role="status" aria-label="Cargando inicio" className="space-y-4"><Skeleton className="h-24 w-full" /><Skeleton className="h-48 w-full" /></div>}
      {home.isError && (
        <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border p-4">
          <p className="text-sm">No se pudo cargar el inicio.</p>
          <Button variant="outline" size="sm" onClick={() => void home.refetch()} disabled={home.isFetching}>Reintentar</Button>
        </div>
      )}
      {!home.isError && home.data && <SDUIRenderer document={home.data} />}
    </>
  )
}
