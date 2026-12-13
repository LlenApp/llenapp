import { z } from 'zod'
import { rateSchema } from '@/lib/rateSchema'

export const actionPaths = {
  sales: '/panel/ventas', orders: '/panel/pedidos', review_orders: '/panel/pedidos?tab=review',
  rate: '/panel/tasa', payments: '/panel/pagos', products: '/panel/productos',
  water: '/panel/agua', reminders: '/panel/clientes?ver=hoy', quality: '/panel/calidad',
} as const

const action = z.enum(Object.keys(actionPaths) as (keyof typeof actionPaths)[])
const count = z.number().int().nonnegative()
const level = z.object({ level: z.number(), capacity: z.number(), count })
const section = z.discriminatedUnion('type', [
  z.object({ type: z.literal('setup'), steps: z.object({
    rate: z.boolean().optional(), tanks: z.boolean().optional(), products: z.boolean().optional(),
    cash: z.boolean().optional(), delivery: z.boolean().optional(), payments: z.boolean().optional(),
  }) }),
  z.object({ type: z.literal('kpi_grid'), usd: z.number(), ves: z.number(), count, rate: rateSchema,
    pendingMobile: count, salesActionId: z.literal('sales'), rateActionId: z.literal('rate'), paymentsActionId: z.literal('payments') }),
  z.object({ type: z.literal('notice'), items: z.array(z.object({ text: z.string(), actionId: action })).max(40) }),
  z.object({ type: z.literal('weekly_chart'), points: z.array(z.object({ date: z.iso.date(), usd: z.number() })).length(7) }),
  z.object({ type: z.literal('pending_orders'), fresh: count, open: count, review: count,
    actionId: z.literal('orders'), reviewActionId: z.literal('review_orders') }),
  z.object({ type: z.literal('inventory'), items: z.array(z.object({ id: z.string(), name: z.string(),
    stock_qty: z.number(), unit_label: z.string() })).max(6), actionId: z.literal('products') }),
  z.object({ type: z.literal('water_levels'), levels: z.object({ filtered: level.optional(), raw: level.optional() }), actionId: z.literal('water') }),
])

export const homeSchema = z.object({
  schemaVersion: z.literal(1),
  revision: z.string().regex(/^[a-f0-9]{32}$/),
  sections: z.array(section).max(7),
}).refine(({ sections }) => new Set(sections.map((item) => item.type)).size === sections.length, 'Sección repetida')

export type HomeDocument = z.infer<typeof homeSchema>
export type HomeSection<K extends z.infer<typeof section>['type']> = Extract<z.infer<typeof section>, { type: K }>
