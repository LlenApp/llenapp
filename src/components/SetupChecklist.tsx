import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, ChevronRight, Circle } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { useCurrentRate, useProducts, useTanks, useTenantSettings } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

type StepItem = {
  key: string
  label: string
  hint: string
  to: string
  done: boolean
}

/**
 * Guided setup card shown on HomePage until the company has everything it
 * needs to sell in POS and receive orders on the web.
 */
export function SetupChecklist() {
  const { membership, hasModule } = useAuth()
  const tenantId = membership!.tenant_id
  const pos = hasModule('pos')
  const water = hasModule('water_inventory')
  const cash = hasModule('cash')
  const delivery = hasModule('delivery')
  const webOrders = hasModule('web_orders')

  const rate = useCurrentRate(pos ? tenantId : undefined)
  const tanks = useTanks(water ? tenantId : undefined)
  const products = useProducts(pos ? tenantId : undefined, water)
  const settings = useTenantSettings(webOrders ? tenantId : undefined)

  const registers = useQuery({
    queryKey: ['setup-registers', tenantId],
    enabled: cash,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cash_registers')
        .select('id, is_active')
        .eq('tenant_id', tenantId)
      if (error) throw error
      return data
    },
  })

  const zonesSlots = useQuery({
    queryKey: ['setup-zones-slots', tenantId],
    enabled: delivery,
    queryFn: async () => {
      const [z, s] = await Promise.all([
        supabase.from('delivery_zones').select('id').eq('tenant_id', tenantId).eq('is_active', true),
        supabase.from('delivery_slots').select('id').eq('tenant_id', tenantId).eq('is_active', true),
      ])
      if (z.error) throw z.error
      if (s.error) throw s.error
      return { zones: z.data.length, slots: s.data.length }
    },
  })

  const loading =
    (pos && (rate.isPending || products.isPending)) ||
    (water && tanks.isPending) ||
    (cash && registers.isPending) ||
    (delivery && zonesSlots.isPending) ||
    (webOrders && settings.isPending)

  if (loading) return null

  const steps: StepItem[] = []

  if (pos) {
    steps.push({
      key: 'rate',
      label: 'Cargar tasa del día',
      hint: 'Automática por BCV o fijada a mano',
      to: '/panel/tasa',
      done: !!rate.data,
    })
  }

  if (water) {
    const hasFilteredTank = (tanks.data ?? []).some((t) => t.is_active && t.water_type === 'filtered')
    steps.push({
      key: 'tanks',
      label: 'Configurar tanques de agua filtrada',
      hint: 'Para descontar litros automáticamente al vender',
      to: '/panel/agua',
      done: hasFilteredTank,
    })
  }

  if (pos) {
    const activeProds = (products.data ?? []).filter((p) => p.is_active)
    const hasRecipeIfWater = !water || activeProds.some((p) => p.recipe !== null)
    steps.push({
      key: 'products',
      label: water ? 'Activar productos y su receta en litros' : 'Activar catálogo de productos',
      hint: webOrders ? 'Marca también cuáles se piden por la web' : 'Precios en USD y atajos F1–F9',
      to: '/panel/productos',
      done: activeProds.length > 0 && hasRecipeIfWater,
    })
  }

  if (cash) {
    const hasRegister = (registers.data ?? []).some((r) => r.is_active)
    steps.push({
      key: 'cash',
      label: 'Crear al menos una caja activa',
      hint: 'Requerido para abrir turnos y cobrar en el POS',
      to: '/panel/caja',
      done: hasRegister,
    })
  }

  if (delivery) {
    const ok = (zonesSlots.data?.zones ?? 0) > 0 && (zonesSlots.data?.slots ?? 0) > 0
    steps.push({
      key: 'delivery',
      label: 'Definir zonas y turnos de entrega',
      hint: 'Ej: Mañana y Tarde · indispensable para recibir pedidos web',
      to: '/panel/empresa',
      done: ok,
    })
  }

  if (webOrders) {
    const pay = (settings.data?.payments ?? {}) as Record<string, string>
    const hasPaymentInfo = !!(pay.mobile_bank && pay.mobile_phone && pay.mobile_id) || !!pay.binance
    steps.push({
      key: 'payments',
      label: 'Cargar datos de Pago móvil o Binance',
      hint: 'Para que tus clientes paguen y suban el comprobante desde el portal',
      to: '/panel/empresa',
      done: hasPaymentInfo,
    })
  }

  const doneCount = steps.filter((s) => s.done).length
  if (steps.length === 0 || doneCount === steps.length) return null

  return (
    <section aria-label="Puesta en marcha" className="mb-6 overflow-hidden rounded-lg border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <div>
          <h2 className="text-base font-bold">Deja tu planta lista para operar</h2>
          <p className="text-xs text-muted-foreground">Completa estos pasos iniciales para vender en planta y recibir pedidos web.</p>
        </div>
        <span className="rounded-full bg-accent px-3 py-1 text-xs font-bold text-accent-foreground tabular-nums">
          {doneCount} de {steps.length} listos
        </span>
      </div>
      <ul className="divide-y divide-border-subtle">
        {steps.map((s) => (
          <li key={s.key}>
            <Link to={s.to} className="flex items-center gap-3 px-4 py-3 hover:bg-secondary">
              {s.done ? (
                <CheckCircle2 className="size-5 shrink-0 text-success" aria-hidden />
              ) : (
                <Circle className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              )}
              <div className="min-w-0 flex-1">
                <p className={cn('text-sm font-semibold', s.done && 'text-muted-foreground line-through')}>{s.label}</p>
                {!s.done && <p className="text-xs text-muted-foreground">{s.hint}</p>}
              </div>
              {!s.done && <ChevronRight className="size-4 text-muted-foreground" aria-hidden />}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
