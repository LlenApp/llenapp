import { Badge } from '@/components/ui/badge'
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, type PaymentStatus } from '@/lib/orders'

export function StatusBadge({ status }: { status: string }) {
  return <Badge variant={ORDER_STATUS_VARIANT[status] ?? 'neutral'}>{ORDER_STATUS_LABELS[status] ?? status}</Badge>
}

/** Identidad 2.1 state colors: new = aviso, confirmed = confirmado, on the way = en camino, delivered = éxito. */
const ORDER_STATUS_VARIANT: Record<string, 'warning' | 'confirmed' | 'info' | 'success' | 'destructive'> = {
  new: 'warning',
  confirmed: 'confirmed',
  dispatched: 'info',
  delivered: 'success',
  cancelled: 'destructive',
}

export function PaymentBadge({ status }: { status: PaymentStatus }) {
  const variant = status === 'paid' ? 'success' : status === 'reported' ? 'warning' : 'neutral'
  return <Badge variant={variant}>{PAYMENT_STATUS_LABELS[status]}</Badge>
}
