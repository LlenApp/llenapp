import { queryOptions, useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { rateSchema } from '@/lib/rateSchema'
import { supabase } from '@/lib/supabase'

export const shiftSchema = z
  .object({
    id: z.string(),
    opened_at: z.string(),
    opened_by: z.string(),
    opening_usd: z.coerce.number(),
    opening_ves: z.coerce.number(),
  })
  .nullable()

const productSchema = z.object({
  id: z.string(),
  name: z.string(),
  price_usd: z.coerce.number(),
  delivery_price_usd: z.coerce.number().nullable(),
  wholesale_price_usd: z.coerce.number().nullable(),
  shortcut: z.number().nullable(),
  stock_mode: z.enum(['none', 'units']),
  stock_qty: z.coerce.number(),
  unit_label: z.string(),
  sort_order: z.number(),
  is_active: z.literal(true),
  web_enabled: z.boolean(),
}).transform((product) => ({ ...product, recipe: null }))

const bootstrapSchema = z.object({
  registers: z.array(z.object({ id: z.string(), name: z.string(), shift: shiftSchema })),
  rate: rateSchema,
  products: z.array(productSchema),
})

export function posBootstrapOptions(tenantId: string) {
  return queryOptions({
    queryKey: ['pos-bootstrap', tenantId],
    staleTime: 5_000,
    refetchInterval: 10 * 60_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('get_pos_bootstrap', { p_tenant_id: tenantId }).abortSignal(signal)
      if (error) throw error
      return bootstrapSchema.parse(data)
    },
  })
}

export function usePosBootstrap(tenantId: string) {
  return useQuery(posBootstrapOptions(tenantId))
}

export const loadPosPage = () => import('./PosPage')
