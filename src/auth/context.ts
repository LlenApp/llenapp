import { createContext, useContext } from 'react'
import type { Session } from '@supabase/supabase-js'
import { z } from 'zod'

export const roleSchema = z.enum(['owner', 'admin', 'seller', 'station'])
export type Role = z.infer<typeof roleSchema>

export const licenseSchema = z.object({
  status: z.enum(['active', 'warning', 'suspended']),
  message: z.string().nullable().optional(),
  due: z.string().nullable().optional(),
})
export type LicenseInfo = z.infer<typeof licenseSchema>

const membershipSchema = z.object({
  tenant_id: z.string().uuid(),
  tenant_name: z.string(),
  tenant_slug: z.string(),
  role: roleSchema,
  can_dispatch: z.boolean(),
  license: licenseSchema.optional().default({ status: 'active' }),
  modules: z.array(z.string()),
})
export type Membership = z.infer<typeof membershipSchema>

/** Shape returned by the `get_my_context` RPC, validated at runtime. */
export const userContextSchema = z.object({
  user_id: z.string().uuid(),
  full_name: z.string().nullable(),
  memberships: z.array(membershipSchema),
})
export type UserContext = z.infer<typeof userContextSchema>

export type AuthState = {
  status: 'loading' | 'signed-out' | 'signed-in'
  session: Session | null
  user: UserContext | null
  /** The company the user is working in right now. */
  membership: Membership | null
  setActiveTenant: (tenantId: string) => void
  hasModule: (code: string) => boolean
  signOut: () => Promise<void>
  error: string | null
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

export const ROLE_LABELS: Record<Role, string> = {
  owner: 'Dueño',
  admin: 'Administrador',
  seller: 'Vendedor',
  station: 'Estación',
}
