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
  return `${window.location.origin}/pedir/${slug}`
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
  company: z.object({ name: z.string(), phone: z.string().nullable() }),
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
