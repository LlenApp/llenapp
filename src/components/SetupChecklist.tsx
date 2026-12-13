import { Link } from 'react-router'
import { CheckCircle2, ChevronRight, Circle } from 'lucide-react'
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
export type SetupStatus = Partial<Record<'rate' | 'tanks' | 'products' | 'cash' | 'delivery' | 'payments', boolean>>

export function SetupChecklist({ status, water, webOrders }: { status: SetupStatus; water: boolean; webOrders: boolean }) {
  const steps: StepItem[] = []

  if (status.rate !== undefined) {
    steps.push({
      key: 'rate',
      label: 'Cargar tasa del día',
      hint: 'Automática por BCV o fijada a mano',
      to: '/panel/tasa',
      done: status.rate,
    })
  }

  if (status.tanks !== undefined) {
    steps.push({
      key: 'tanks',
      label: 'Configurar tanques de agua filtrada',
      hint: 'Para descontar litros automáticamente al vender',
      to: '/panel/agua',
      done: status.tanks,
    })
  }

  if (status.products !== undefined) {
    steps.push({
      key: 'products',
      label: water ? 'Activar productos y su receta en litros' : 'Activar catálogo de productos',
      hint: webOrders ? 'Marca también cuáles se piden por la web' : 'Precios en USD y atajos F1–F9',
      to: '/panel/productos',
      done: status.products,
    })
  }

  if (status.cash !== undefined) {
    steps.push({
      key: 'cash',
      label: 'Crear al menos una caja activa',
      hint: 'Requerido para abrir turnos y cobrar en el POS',
      to: '/panel/caja',
      done: status.cash,
    })
  }

  if (status.delivery !== undefined) {
    steps.push({
      key: 'delivery',
      label: 'Definir zonas y turnos de entrega',
      hint: 'Ej: Mañana y Tarde · indispensable para recibir pedidos web',
      to: '/panel/empresa',
      done: status.delivery,
    })
  }

  if (status.payments !== undefined) {
    steps.push({
      key: 'payments',
      label: 'Cargar datos de Pago móvil o Binance',
      hint: 'Para que tus clientes paguen y suban el comprobante desde el portal',
      to: '/panel/empresa',
      done: status.payments,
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
