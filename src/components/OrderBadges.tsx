import { Badge } from '@/components/ui/badge'
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, type PaymentStatus } from '@/lib/orders'

export function StatusBadge({ status }: { status: string }) {
  const variant = status === 'delivered' ? 'success' : status === 'cancelled' ? 'outline' : status === 'new' ? 'warning' : 'secondary'
  return <Badge variant={variant}>{ORDER_STATUS_LABELS[status] ?? status}</Badge>
}

export function PaymentBadge({ status }: { status: PaymentStatus }) {
  const variant = status === 'paid' ? 'success' : status === 'reported' ? 'warning' : 'outline'
  return <Badge variant={variant}>{PAYMENT_STATUS_LABELS[status]}</Badge>
}
