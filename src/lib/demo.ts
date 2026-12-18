import type { Membership } from '@/auth/context'

/** The public demo plant (Agua Cristalina). /demo signs visitors into it. */
export const DEMO_SLUG = 'demo-llenapp'

/** PIN of the demo seller, shown on the demo screens (set in migration 20261218200000). */
export const DEMO_SELLER_PIN = '2468'

export function isDemoMembership(membership: Pick<Membership, 'tenant_slug'> | null | undefined) {
  return membership?.tenant_slug === DEMO_SLUG
}
