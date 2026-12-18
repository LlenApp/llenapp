import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { isDemoMembership } from '@/lib/demo'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { AuthContext, userContextSchema, type AuthState } from './context'

const ACTIVE_TENANT_KEY = 'active-tenant-id'

function readActiveTenant(): string | null {
  try {
    return localStorage.getItem(ACTIVE_TENANT_KEY)
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [sessionLoaded, setSessionLoaded] = useState(false)
  const [activeTenantId, setActiveTenantId] = useState<string | null>(readActiveTenant)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
      setSessionLoaded(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id ?? null

  const contextQuery = useQuery({
    queryKey: ['my-context', userId],
    enabled: !!userId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_my_context')
      if (error) throw error
      return userContextSchema.parse(data)
    },
  })
  const user = contextQuery.isError ? null : contextQuery.data ?? null

  const membership = useMemo(() => {
    if (!user || user.memberships.length === 0) return null
    return user.memberships.find((m) => m.tenant_id === activeTenantId) ?? user.memberships[0]
  }, [user, activeTenantId])

  const setActiveTenant = useCallback((tenantId: string) => {
    setActiveTenantId(tenantId)
    try {
      localStorage.setItem(ACTIVE_TENANT_KEY, tenantId)
    } catch {
      // Storage unavailable (private mode): the choice lasts for this tab only.
    }
  }, [])

  const hasModule = useCallback(
    (code: string) => !!membership?.modules.includes(code),
    [membership],
  )

  const signOut = useCallback(async () => {
    // The demo account is shared: leaving it must not end the other visitors' sessions.
    await supabase.auth.signOut(isDemoMembership(membership) ? { scope: 'local' } : undefined)
    queryClient.clear()
  }, [queryClient, membership])

  const value = useMemo<AuthState>(() => {
    let status: AuthState['status'] = 'loading'
    if (sessionLoaded && !session) status = 'signed-out'
    else if (session && (user || contextQuery.isError)) status = 'signed-in'

    return {
      status,
      session,
      user,
      membership,
      setActiveTenant,
      hasModule,
      signOut,
      error: contextQuery.error ? toSpanishError(contextQuery.error) : null,
    }
  }, [sessionLoaded, session, user, membership, contextQuery.isError, contextQuery.error, setActiveTenant, hasModule, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
