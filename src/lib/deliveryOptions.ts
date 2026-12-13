import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'

export function useZonesSlots(tenantId: string, enabled = true) {
  return useQuery({
    queryKey: ['zones-slots', tenantId],
    enabled,
    queryFn: async () => {
      const [zones, slots] = await Promise.all([
        supabase.from('delivery_zones').select('id, name, is_active, sort_order').eq('tenant_id', tenantId).order('sort_order').order('name'),
        supabase.from('delivery_slots').select('id, name, is_active, sort_order').eq('tenant_id', tenantId).order('sort_order').order('name'),
      ])
      if (zones.error) throw zones.error
      if (slots.error) throw slots.error
      return { zones: zones.data, slots: slots.data }
    },
  })
}
