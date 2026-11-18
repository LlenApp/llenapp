import { Link, useSearchParams } from 'react-router'
import { ArrowLeft, Printer } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate, formatQty, formatUsd, PAYMENT_LABELS, todayInCaracas } from '@/lib/format'
import { formatPhone } from '@/lib/orders'
import { useDrivers, useOrders } from './DispatchPage'
import { useZonesSlots } from './StaffOrderDialog'

/** Printable route sheet per driver: what to deliver, where, and blanks for bottles and signature. */
export function ManifestPage() {
  const { membership } = useAuth()
  const tenantId = membership!.tenant_id
  const [params] = useSearchParams()
  const date = params.get('fecha') ?? todayInCaracas()
  const slot = params.get('turno') ?? ''

  const orders = useOrders(tenantId, date)
  const drivers = useDrivers(tenantId)
  const zs = useZonesSlots(tenantId)

  const pending = (orders.data ?? []).filter((o) => (o.status === 'confirmed' || o.status === 'dispatched') && (!slot || o.slot_id === slot))
  const groups = new Map<string, typeof pending>()
  for (const o of pending) {
    const key = o.driver_id ?? ''
    groups.set(key, [...(groups.get(key) ?? []), o])
  }
  const driverName = (id: string) => (id ? drivers.data?.find((d) => d.id === id)?.name ?? 'Repartidor' : 'Sin repartidor')
  const zone = (id: string | null) => zs.data?.zones.find((z) => z.id === id)?.name ?? ''
  const slotName = slot ? zs.data?.slots.find((s) => s.id === slot)?.name : 'todos los turnos'

  return (
    <>
      <div className="mb-4 flex items-center justify-between print:hidden">
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link to="/panel/despacho"><ArrowLeft aria-hidden /> Despacho</Link>
        </Button>
        <Button onClick={() => window.print()}><Printer aria-hidden /> Imprimir</Button>
      </div>

      <div className="manifest">
        <h1 className="text-lg font-semibold">Manifiesto de reparto</h1>
        <p className="mb-4 text-sm text-muted-foreground">
          {membership!.tenant_name} · {formatDate(date)} · {slotName}
        </p>

        {orders.isPending && <Skeleton className="h-48" />}
        {!orders.isPending && pending.length === 0 && (
          <p className="text-sm text-muted-foreground">No hay pedidos confirmados para este día y turno.</p>
        )}

        {[...groups.entries()].map(([driver, list]) => (
          <section key={driver} className="mb-6 break-inside-avoid">
            <h2 className="mb-2 text-sm font-semibold">
              {driverName(driver)} · {list.length} pedidos · {formatUsd(list.reduce((s, o) => s + o.total_usd, 0))}
            </h2>
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full min-w-[720px] border-collapse text-xs print:min-w-0 print:text-[10px]">
                <thead>
                  <tr className="text-left">
                    {['#', 'Cliente', 'Dirección', 'Productos', 'Total', 'Pago', 'Dejó', 'Recogió', 'Firma'].map((h) => (
                      <th key={h} className="border px-2 py-1 font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {list.map((o) => (
                    <tr key={o.id} className="align-top">
                      <td className="border px-2 py-1.5 font-mono">{String(o.number).padStart(4, '0')}</td>
                      <td className="border px-2 py-1.5">
                        {o.contact_name}
                        <br />
                        <span className="font-mono">{formatPhone(o.phone)}</span>
                      </td>
                      <td className="border px-2 py-1.5">
                        {o.address}
                        {zone(o.zone_id) && <><br /><span className="text-muted-foreground">{zone(o.zone_id)}</span></>}
                        {o.notes && <><br />Nota: {o.notes}</>}
                      </td>
                      <td className="border px-2 py-1.5">{o.order_items.map((i) => `${formatQty(i.qty)} ${i.product_name}`).join(', ')}</td>
                      <td className="border px-2 py-1.5 text-right font-mono">{formatUsd(o.total_usd)}</td>
                      <td className="border px-2 py-1.5">{o.payment_hint ? PAYMENT_LABELS[o.payment_hint] : ''}</td>
                      <td className="w-12 border px-2 py-1.5" />
                      <td className="w-12 border px-2 py-1.5" />
                      <td className="w-24 border px-2 py-1.5" />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </>
  )
}
