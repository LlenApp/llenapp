import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { supabase } from './supabase'
import { formatUsd } from './format'

export type TemplateKey = 'order_received' | 'order_confirmed' | 'order_on_the_way' | 'repurchase_reminder'

export const TEMPLATE_LABELS: Record<TemplateKey, string> = {
  order_received: 'Pedido recibido',
  order_confirmed: 'Pedido confirmado',
  order_on_the_way: 'Pedido en camino',
  repurchase_reminder: 'Recordatorio de recompra',
}

export const TEMPLATE_VARIABLES = ['{nombre}', '{numero}', '{total}', '{turno}', '{empresa}', '{enlace}']

/** Fills {nombre}, {numero}… in a template. Unknown variables are left empty. */
export function fillTemplate(body: string, values: Record<string, string | number | null | undefined>) {
  return body.replace(/\{(\w+)\}/g, (_, key: string) => {
    const v = values[key]
    return v === null || v === undefined ? '' : String(v)
  })
}

export function useTemplates(tenantId: string | undefined) {
  return useQuery({
    queryKey: ['templates', tenantId],
    enabled: !!tenantId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('message_templates').select('key, body').eq('tenant_id', tenantId!)
      if (error) throw error
      return Object.fromEntries(data.map((t) => [t.key, t.body])) as Partial<Record<TemplateKey, string>>
    },
  })
}

/** Phone stored as 58XXXXXXXXXX -> "0412 123 4567". */
export function formatPhone(phone: string) {
  const local = phone.startsWith('58') ? `0${phone.slice(2)}` : phone
  return local.replace(/^(\d{4})(\d{3})(\d{4})$/, '$1 $2 $3')
}

export function orderTrackUrl(id: string, signature: string) {
  return `${window.location.origin}/pedido/${id}?s=${signature}`
}

export function portalUrl(slug: string) {
  return `${window.location.origin}/${slug}`
}

export const ORDER_STATUS_LABELS: Record<string, string> = {
  new: 'Nuevo',
  confirmed: 'Confirmado',
  dispatched: 'En camino',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
}

const num = z.coerce.number()
export const publicOrderSchema = z.object({
  id: z.string(),
  number: num,
  status: z.string(),
  delivery_date: z.string(),
  slot: z.string().nullable(),
  zone: z.string().nullable(),
  contact_name: z.string(),
  total_usd: num,
  rate_ves: num.nullable().optional(),
  payment_status: z.enum(['unpaid', 'reported', 'paid']).optional(),
  company: z.object({
    name: z.string(),
    phone: z.string().nullable(),
    payments: z.record(z.string(), z.string()).optional(),
  }),
  items: z.array(z.object({ name: z.string(), qty: num, unit_price_usd: num })),
  created_at: z.string(),
  dispatched_at: z.string().nullable(),
  delivered_at: z.string().nullable(),
  signature: z.string().optional(),
})
export type PublicOrder = z.infer<typeof publicOrderSchema>

/** Standard values for message templates about an order. */
export function orderTemplateValues(o: {
  contact_name: string
  number: number
  total_usd: number
  slot?: string | null
  company: string
  link?: string
}) {
  return {
    nombre: o.contact_name.split(' ')[0],
    numero: String(o.number).padStart(4, '0'),
    total: formatUsd(o.total_usd),
    turno: o.slot?.toLowerCase() ?? '',
    empresa: o.company,
    enlace: o.link ?? '',
  }
}

// ---------------------------------------------------------------------
// Payments reported by customers
// ---------------------------------------------------------------------
export type PaymentStatus = 'unpaid' | 'reported' | 'paid'

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  unpaid: 'Sin pagar',
  reported: 'Pago por revisar',
  paid: 'Pagado',
}

/** Company payment data shown to customers (settings.payments). */
export type CompanyPayments = {
  mobile_bank?: string
  mobile_phone?: string
  mobile_id?: string
  binance?: string
}

export type PaymentReport = {
  id: number
  method: string
  amount: number
  currency: string
  reference: string | null
  proof_path: string | null
  status: 'pending' | 'accepted' | 'rejected'
  review_note: string | null
  created_at: string
}

/** Paid status includes orders already charged at the POS. */
export function paymentStatusOf(status: string, reports: { status: string }[], saleId?: string | null): PaymentStatus {
  if (saleId || status === 'delivered' || reports.some((r) => r.status === 'accepted')) return 'paid'
  if (reports.some((r) => r.status === 'pending')) return 'reported'
  return 'unpaid'
}

/** Accepted reports, as payments to close the sale with. */
export function acceptedPayments(reports: { method: string; amount: number | string; currency: string; reference: string | null; status: string }[]) {
  return reports
    .filter((r) => r.status === 'accepted')
    .map((r) => ({ method: r.method, amount: Number(r.amount), currency: r.currency, reference: r.reference }))
}

/** Sends "Ya pagué" (with optional proof file) to the report-payment Edge Function. */
export async function reportPayment(input: {
  orderId: string
  signature: string
  method: 'mobile_payment' | 'usdt'
  amount: string
  reference: string
  file: File | null
}) {
  const form = new FormData()
  form.set('order_id', input.orderId)
  form.set('signature', input.signature)
  form.set('method', input.method)
  form.set('amount', input.amount)
  form.set('reference', input.reference)
  if (input.file) form.set('file', input.file)

  const { supabase } = await import('./supabase')
  const { data, error } = await supabase.functions.invoke<{ report_id?: number; error?: string }>('report-payment', { body: form })
  if (error) {
    const ctx = (error as { context?: Response }).context
    const body = ctx && typeof ctx.json === 'function' ? ((await ctx.json().catch(() => null)) as { error?: string } | null) : null
    throw new Error(body?.error ?? 'No se pudo enviar el pago. Revisa tu conexión e intenta de nuevo.')
  }
  if (!data?.report_id) throw new Error(data?.error ?? 'No se pudo enviar el pago')
  return data.report_id
}

export function useOrdersList(tenantId: string, enabled = true) {
  return useQuery({
    queryKey: ['orders-list', tenantId],
    enabled,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, number, status, channel, contact_name, phone, delivery_date, total_usd, created_at, payment_hint, sale_id, zone:delivery_zones(name), slot:delivery_slots(name), order_payment_reports(status)')
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false })
        .limit(400)
      if (error) throw error
      return data.map((o) => ({
        ...o,
        number: Number(o.number),
        total_usd: Number(o.total_usd),
        payment: paymentStatusOf(o.status, o.order_payment_reports, o.sale_id),
      }))
    },
  })
}

