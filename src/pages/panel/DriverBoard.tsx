import { useState } from 'react'
import { Link } from 'react-router'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { GripVertical, Hand, Truck } from 'lucide-react'
import { PaymentBadge } from '@/components/OrderBadges'
import { Button } from '@/components/ui/button'
import { formatQty, formatUsd } from '@/lib/format'
import { paymentStatusOf } from '@/lib/orders'
import { cn } from '@/lib/utils'
import type { OrderRow } from './DispatchPage'

const UNASSIGNED = 'unassigned'

/** Where the finger/pointer is wins; the keyboard (no pointer) falls back to overlap. */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args)
  return hits.length > 0 ? hits : rectIntersection(args)
}
const pad = (n: number) => String(n).padStart(4, '0')

type Props = {
  orders: OrderRow[]
  drivers: { id: string; name: string }[]
  zoneName: (id: string | null) => string
  slotName: (id: string | null) => string
  busy: boolean
  onAssign: (orderId: string, driverId: string) => void
  onDispatchAll: (driverId: string, orderIds: string[]) => void
}

/** Only orders that have not left yet can be (re)assigned. */
const movable = (o: OrderRow) => o.status === 'new' || o.status === 'confirmed'

/**
 * "Por chofer" board: drag an order onto a driver to assign (and confirm) it.
 * Mouse: drag right away. Touch: press and hold ~0.2 s, then drag (a tray of
 * drivers slides up on phones). Keyboard: Space to pick up, arrows to move,
 * Space to drop. Without dragging: tap a driver's name on the order.
 */
export function DriverBoard({ orders, drivers, zoneName, slotName, busy, onAssign, onDispatchAll }: Props) {
  const [dragging, setDragging] = useState<OrderRow | null>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  )

  const open = orders.filter((o) => o.status !== 'cancelled' && o.status !== 'delivered')
  const unassigned = open.filter((o) => !o.driver_id)
  const columns = [
    { id: UNASSIGNED, name: 'Sin asignar', list: unassigned },
    ...drivers.map((d) => ({ id: d.id, name: d.name, list: open.filter((o) => o.driver_id === d.id) })),
  ]
  const nameOf = (id: string) => columns.find((c) => c.id === id.replace(/^chip:/, ''))?.name ?? ''
  const delivered = (driverId: string) => orders.filter((o) => o.status === 'delivered' && o.driver_id === driverId).length

  function onDragStart(e: DragStartEvent) {
    setDragging(open.find((o) => o.id === e.active.id) ?? null)
  }
  function onDragEnd(e: DragEndEvent) {
    setDragging(null)
    const raw = e.over?.id as string | undefined
    const target = raw?.startsWith('chip:') ? raw.slice(5) : raw
    const order = open.find((o) => o.id === e.active.id)
    if (!order || !target || target === UNASSIGNED || target === order.driver_id) return
    onAssign(order.id, target)
  }

  if (drivers.length === 0) {
    return (
      <p className="rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
        No hay choferes. En Personal, activa "Reparte en moto" a quien haga delivery.
      </p>
    )
  }

  return (
    <DndContext sensors={sensors} collisionDetection={collision} measuring={{ droppable: { strategy: MeasuringStrategy.Always } }} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}
      accessibility={{
        screenReaderInstructions: { draggable: 'Para mover un pedido, presiona espacio, usa las flechas para elegir el chofer y presiona espacio otra vez.' },
        announcements: {
          onDragStart: () => 'Pedido tomado.',
          onDragOver: ({ over }) => (over ? `Sobre ${nameOf(String(over.id))}.` : 'Fuera de los choferes.'),
          onDragEnd: ({ over }) => (over && over.id !== UNASSIGNED ? `Asignado a ${nameOf(String(over.id))}.` : 'No se movió.'),
          onDragCancel: () => 'Cancelado. No se movió.',
        },
      }}>
      <p className="mb-3 flex items-start gap-2 rounded-md border bg-card px-3 py-2 text-xs text-muted-foreground">
        <Hand className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span>
          <span className="hidden md:inline">Arrastra un pedido hasta el chofer</span>
          <span className="md:hidden">Mantén presionado un pedido y arrástralo al chofer</span>, o toca el nombre del chofer en el pedido.
          Queda asignado y confirmado; luego usa <b className="text-foreground">Despachar</b> cuando salga.
        </span>
      </p>
      {/* Pending orders on the left, every driver visible at once on the right (no sideways scrolling). */}
      <div className="grid items-start gap-3 md:grid-cols-[minmax(16rem,20rem)_1fr]">
        {columns.slice(0, 1).map((c) => (
          <Column key={c.id} id={c.id} name={c.name} count={c.list.length} delivered={null}
            total={c.list.reduce((s, o) => s + o.total_usd, 0)} droppable={false} dragging={!!dragging} action={null}>
            {c.list.map((o) => (
              <DraggableOrder key={o.id} order={o} zone={zoneName(o.zone_id)} slot={slotName(o.slot_id)}
                drivers={drivers} busy={busy} onAssign={onAssign} />
            ))}
            {c.list.length === 0 && (
              <li className="rounded-md border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
                {open.length ? 'Todos los pedidos por entregar tienen chofer.' : 'No hay pedidos por entregar para este día y turno.'}
              </li>
            )}
          </Column>
        ))}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] items-start gap-3">
          {columns.slice(1).map((c) => {
            const ready = c.list.filter((o) => o.status === 'confirmed').map((o) => o.id)
            return (
              <Column key={c.id} id={c.id} name={c.name} count={c.list.length} delivered={delivered(c.id)}
                total={c.list.reduce((s, o) => s + o.total_usd, 0)} droppable dragging={!!dragging}
                action={ready.length > 0 ? (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => onDispatchAll(c.id, ready)}>
                    <Truck aria-hidden /> Despachar {ready.length}
                  </Button>
                ) : null}>
                {c.list.map((o) => (
                  <DraggableOrder key={o.id} order={o} zone={zoneName(o.zone_id)} slot={slotName(o.slot_id)}
                    drivers={drivers.filter((d) => d.id !== c.id)} busy={busy} onAssign={onAssign} reassign />
                ))}
                {c.list.length === 0 && (
                  <li className="rounded-md border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">
                    {dragging ? 'Suelta aquí' : 'Sin pedidos. Arrastra uno aquí.'}
                  </li>
                )}
              </Column>
            )
          })}
        </div>
      </div>
      {/* Phone: while dragging, every driver is one short move away. */}
      <div aria-hidden={!dragging}
        className={cn('fixed inset-x-2 bottom-24 z-20 rounded-[20px] border bg-card p-2 shadow-e2 transition-transform md:hidden',
          dragging ? 'translate-y-0' : 'pointer-events-none translate-y-[200%]')}>
        <p className="px-1 pb-1.5 text-xs font-bold text-muted-foreground">Suelta sobre el chofer</p>
        <div className="grid grid-cols-2 gap-2">
          {drivers.map((d) => <DriverChip key={d.id} id={d.id} name={d.name} />)}
        </div>
      </div>
      <DragOverlay dropAnimation={null}>
        {dragging ? <OrderCard order={dragging} zone={zoneName(dragging.zone_id)} slot={slotName(dragging.slot_id)} lifted /> : null}
      </DragOverlay>
    </DndContext>
  )
}

function Column({ id, name, count, delivered, total, droppable, dragging, action, children }: {
  id: string
  name: string
  count: number
  delivered: number | null
  total: number
  droppable: boolean
  dragging: boolean
  action: React.ReactNode
  children: React.ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: !droppable })
  return (
    <section ref={setNodeRef} aria-label={name}
      className={cn(
        'flex min-w-0 flex-col rounded-lg border bg-card p-2 transition-colors',
        droppable && dragging && 'border-2 border-dashed border-primary/60',
        isOver && droppable && 'border-solid border-primary bg-accent',
        !droppable && 'bg-secondary',
      )}>
      <header className="mb-2.5 px-1 pt-1">
        <div className="flex items-center gap-2.5">
          {droppable && (
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-extrabold text-primary-text" aria-hidden>
              {name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
            </span>
          )}
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold">{name}</h2>
            <p className="text-xs text-muted-foreground tabular-nums">
              {count} por entregar · {formatUsd(total)}{delivered ? ` · ${delivered} entregado(s)` : ''}
            </p>
          </div>
        </div>
        {droppable && count + (delivered ?? 0) > 0 && (
          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-secondary" aria-label={`${delivered ?? 0} de ${count + (delivered ?? 0)} entregados`}>
            <div className="h-full rounded-full bg-primary" style={{ width: `${((delivered ?? 0) / (count + (delivered ?? 0))) * 100}%` }} />
          </div>
        )}
      </header>
      <ul className="flex min-h-24 flex-1 flex-col gap-2">{children}</ul>
      {action && <div className="mt-2.5 [&>button]:h-11 [&>button]:w-full">{action}</div>}
    </section>
  )
}

function DriverChip({ id, name }: { id: string; name: string }) {
  const { setNodeRef, isOver } = useDroppable({ id: `chip:${id}` })
  return (
    <div ref={setNodeRef}
      className={cn('flex h-14 items-center justify-center gap-2 rounded-md border-2 border-dashed px-2 text-sm font-bold',
        isOver ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-secondary')}>
      <Truck className="size-4 shrink-0" aria-hidden />
      <span className="truncate">{name}</span>
    </div>
  )
}

function DraggableOrder({ order, zone, slot, drivers, busy, onAssign, reassign }: {
  order: OrderRow
  zone: string
  slot: string
  drivers: { id: string; name: string }[]
  busy: boolean
  onAssign: (orderId: string, driverId: string) => void
  reassign?: boolean
}) {
  const canMove = movable(order)
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: order.id, disabled: !canMove })
  // The quick buttons are an alternative to dragging; they must not start a drag themselves.
  const stop = {
    onMouseDown: (e: React.SyntheticEvent) => e.stopPropagation(),
    onTouchStart: (e: React.SyntheticEvent) => e.stopPropagation(),
    onKeyDown: (e: React.SyntheticEvent) => e.stopPropagation(),
  }
  return (
    <li ref={setNodeRef} {...attributes} {...listeners}
      aria-roledescription={canMove ? 'pedido que se puede arrastrar' : undefined}
      className={cn('touch-manipulation rounded-md outline-none focus-visible:ring-3 focus-visible:ring-focus', canMove && 'cursor-grab active:cursor-grabbing', isDragging && 'opacity-40')}>
      <OrderCard order={order} zone={zone} slot={slot}>
        {canMove && drivers.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1 border-t pt-2" {...stop}>
            <span className="text-[11px] text-muted-foreground">{reassign ? 'Pasar a:' : 'Asignar a:'}</span>
            {drivers.map((d) => (
              <Button key={d.id} type="button" size="xs" variant={reassign ? 'ghost' : 'outline'} disabled={busy}
                onClick={() => onAssign(order.id, d.id)}>
                {d.name.split(' ')[0]}
              </Button>
            ))}
          </div>
        )}
      </OrderCard>
    </li>
  )
}

function OrderCard({ order: o, zone, slot, lifted, children }: { order: OrderRow; zone: string; slot: string; lifted?: boolean; children?: React.ReactNode }) {
  const pay = paymentStatusOf(o.status, o.order_payment_reports)
  return (
    <div className={cn('rounded-md border bg-background p-3 text-sm select-none', lifted && 'rotate-1 cursor-grabbing shadow-e2')}>
      <div className="flex items-start gap-2">
        {movable(o) && <GripVertical className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />}
        <div className="min-w-0 flex-1">
          <Link to={`/panel/pedidos/${o.id}`} className="block truncate font-semibold underline-offset-2 hover:underline">
            <span className="text-xs text-muted-foreground tabular-nums">#{pad(o.number)}</span> {o.contact_name}
          </Link>
          <p className="truncate text-xs text-muted-foreground">{[zone, slot].filter(Boolean).join(' · ') || o.address}</p>
          <p className="truncate text-xs">{o.order_items.map((i) => `${formatQty(i.qty)} ${i.product_name}`).join(', ')}</p>
        </div>
        <span className="shrink-0 font-semibold tabular-nums">{formatUsd(o.total_usd)}</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {o.status === 'new' && <span className="rounded-full bg-warning-muted px-2 py-0.5 text-[11px] font-bold text-warning">Nuevo</span>}
        {o.status === 'dispatched' && <span className="rounded-full bg-info-muted px-2 py-0.5 text-[11px] font-bold text-info">En camino</span>}
        {pay !== 'unpaid' && <PaymentBadge status={pay} />}
      </div>
      {children}
    </div>
  )
}
