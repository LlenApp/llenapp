import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { supabase } from './supabase'

export const rateSchema = z
  .object({
    rate_ves: z.coerce.number(),
    rate_date: z.string(),
    source: z.enum(['bcv', 'manual']),
  })
  .nullable()

export type CurrentRate = NonNullable<z.infer<typeof rateSchema>>

/** Rate in force today for the company (manual beats BCV for the same date). */
export function useCurrentRate(tenantId: string | undefined) {
  return useQuery({
    queryKey: ['rate', tenantId],
    enabled: !!tenantId,
    refetchInterval: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_current_rate', { p_tenant_id: tenantId! })
      if (error) throw error
      return rateSchema.parse(data)
    },
  })
}

export type Product = {
  id: string
  name: string
  price_usd: number
  delivery_price_usd: number | null
  wholesale_price_usd: number | null
  shortcut: number | null
  stock_mode: 'none' | 'units'
  stock_qty: number
  unit_label: string
  sort_order: number
  is_active: boolean
  web_enabled: boolean
  recipe: { liters_per_unit: number; consumed_at: 'sale' | 'production'; apply_loss: boolean } | null
}

export function useProducts(tenantId: string | undefined, withRecipes: boolean) {
  return useQuery({
    queryKey: ['products', tenantId, withRecipes],
    enabled: !!tenantId,
    queryFn: async (): Promise<Product[]> => {
      const { data, error } = await supabase
        .from('products')
        .select('id, name, price_usd, delivery_price_usd, wholesale_price_usd, shortcut, stock_mode, stock_qty, unit_label, sort_order, is_active, web_enabled')
        .eq('tenant_id', tenantId!)
        .order('sort_order')
        .order('name')
      if (error) throw error

      const recipes = new Map<string, Product['recipe']>()
      if (withRecipes) {
        const { data: rows, error: rErr } = await supabase
          .from('product_recipes')
          .select('product_id, liters_per_unit, consumed_at, apply_loss')
          .eq('tenant_id', tenantId!)
        if (rErr) throw rErr
        for (const r of rows) {
          recipes.set(r.product_id, {
            liters_per_unit: Number(r.liters_per_unit),
            consumed_at: r.consumed_at as 'sale' | 'production',
            apply_loss: r.apply_loss,
          })
        }
      }

      return data.map((p) => ({
        ...p,
        price_usd: Number(p.price_usd),
        delivery_price_usd: p.delivery_price_usd == null ? null : Number(p.delivery_price_usd),
        wholesale_price_usd: p.wholesale_price_usd == null ? null : Number(p.wholesale_price_usd),
        stock_qty: Number(p.stock_qty),
        stock_mode: p.stock_mode as Product['stock_mode'],
        recipe: recipes.get(p.id) ?? null,
      }))
    },
  })
}

export type Tank = {
  id: string
  name: string
  capacity_l: number
  water_type: 'raw' | 'filtered'
  level_l: number
  sort_order: number
  is_active: boolean
}

export function useTanks(tenantId: string | undefined) {
  return useQuery({
    queryKey: ['tanks', tenantId],
    enabled: !!tenantId,
    queryFn: async (): Promise<Tank[]> => {
      const { data, error } = await supabase
        .from('tanks')
        .select('id, name, capacity_l, water_type, level_l, sort_order, is_active')
        .eq('tenant_id', tenantId!)
        .order('sort_order')
        .order('name')
      if (error) throw error
      return data.map((t) => ({
        ...t,
        capacity_l: Number(t.capacity_l),
        level_l: Number(t.level_l),
        water_type: t.water_type as Tank['water_type'],
      }))
    },
  })
}

/** Tenant settings with defaults. */
export type TenantSettings = {
  inventory: { on_insufficient: 'warn' | 'block' }
  water: { refill_loss_pct: number }
}

export function readSettings(raw: unknown): TenantSettings {
  const s = (raw ?? {}) as { inventory?: { on_insufficient?: string }; water?: { refill_loss_pct?: number } }
  return {
    inventory: { on_insufficient: s.inventory?.on_insufficient === 'block' ? 'block' : 'warn' },
    water: { refill_loss_pct: Number(s.water?.refill_loss_pct ?? 0) },
  }
}

// ---------------------------------------------------------------------
// Shared queries. Each cache key has exactly ONE shape: pages must use these
// hooks instead of writing their own query with the same key.
// ---------------------------------------------------------------------

export type RawSettings = Record<string, Record<string, unknown> | undefined>

/** Company settings exactly as stored (use readSettings() for typed defaults). */
export function useTenantSettings(tenantId: string | undefined) {
  return useQuery({
    queryKey: ['tenant-settings', tenantId],
    enabled: !!tenantId,
    queryFn: async (): Promise<RawSettings> => {
      const { data, error } = await supabase.from('tenants').select('settings').eq('id', tenantId!).single()
      if (error) throw error
      return (data.settings ?? {}) as RawSettings
    },
  })
}

const dueSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    phone: z.string(),
    last_order_at: z.string(),
    days: z.coerce.number(),
    bottles_held: z.coerce.number(),
  }),
)
export type DueReminder = z.infer<typeof dueSchema>[number]

/** Customers whose repurchase reminder is due (always an array). */
export function useDueReminders(tenantId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['reminders', tenantId],
    enabled: !!tenantId && enabled,
    queryFn: async (): Promise<DueReminder[]> => {
      const { data, error } = await supabase.rpc('get_due_reminders', { p_tenant_id: tenantId! })
      if (error) throw error
      return dueSchema.parse(data)
    },
  })
}

export type MaintenanceTask = {
  id: string
  equipment: string
  task: string
  every_days: number
  last_done_at: string | null
  is_active: boolean
}

export function useMaintenanceTasks(tenantId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['maintenance', tenantId],
    enabled: !!tenantId && enabled,
    queryFn: async (): Promise<MaintenanceTask[]> => {
      const { data, error } = await supabase
        .from('maintenance_tasks')
        .select('id, equipment, task, every_days, last_done_at, is_active')
        .eq('tenant_id', tenantId!)
        .order('sort_order')
      if (error) throw error
      return data
    },
  })
}
