import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import { z } from 'zod'
import { getPortalSupabase } from '@/lib/supabase'

export const portalProfileSchema = z.object({
  name: z.string(),
  phone: z.string(),
  document: z.string(),
  address: z.string(),
  zone_id: z.string().uuid().nullable(),
})
export type PortalProfile = z.infer<typeof portalProfileSchema>

export function usePortalCustomer(slug: string) {
  const [client] = useState(getPortalSupabase)
  const [session, setSession] = useState<Session | null>(null)
  useEffect(() => {
    const { data } = client.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [client])
  const key = ['portal-customer-profile', slug, session?.user.id] as const
  const profile = useQuery({
    queryKey: key,
    enabled: !!session,
    queryFn: async () => {
      const { data, error } = await client.rpc('get_portal_customer_profile', { p_slug: slug })
      if (error) throw error
      return portalProfileSchema.nullable().parse(data)
    },
  })
  return { client, session, profile, key }
}
