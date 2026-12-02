import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { readStoredSession, supabase } from '@/lib/supabase'
import { isNetworkError, toSpanishError } from '@/lib/errors'
import { AuthContext, userContextSchema, type AuthState, type UserContext } from './context'

const ACTIVE_TENANT_KEY = 'active-tenant-id'
const CONTEXT_KEY = (userId: string) => `llenapp-context:${userId}`

function readActiveTenant(): string | null {
  try {
    return localStorage.getItem(ACTIVE_TENANT_KEY)
  } catch {
    return null
  }
}

/** Last context this user got from the server, to open the app without internet. */
function readCachedContext(userId: string): UserContext | null {
  try {
    const parsed = userContextSchema.safeParse(JSON.parse(localStorage.getItem(CONTEXT_KEY(userId)) ?? 'null'))
    return parsed.success && parsed.data.user_id === userId ? parsed.data : null
  } catch {
    return null
  }
}

function saveCachedContext(context: UserContext) {
  try {
    localStorage.setItem(CONTEXT_KEY(context.user_id), JSON.stringify(context))
  } catch {
    // Storage unavailable: offline start just is not available.
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  const [sessionLoaded, setSessionLoaded] = useState(false)
  const [activeTenantId, setActiveTenantId] = useState<string | null>(readActiveTenant)

  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      // No internet to renew an expired token: keep the saved session so the
      // app opens; it is renewed as soon as the connection returns.
      const offlineSession = !data.session && error && isNetworkError(error) ? readStoredSession() : null
      setSession(data.session ?? offlineSession)
      setSessionLoaded(true)
    })
    const { data } = supabase.auth.onAuthStateChange((event, newSession) => {
      // The first value comes from getSession() above (with the offline rule).
      if (event === 'INITIAL_SESSION') return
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
      const context = userContextSchema.parse(data)
      saveCachedContext(context)
      return context
    },
  })

  const offlineContext = useMemo(
    () => (userId && contextQuery.isError && isNetworkError(contextQuery.error) ? readCachedContext(userId) : null),
    [userId, contextQuery.isError, contextQuery.error],
  )
  const user = contextQuery.data ?? offlineContext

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
    const id = session?.user.id
    await supabase.auth.signOut()
    if (id) {
      try {
        localStorage.removeItem(CONTEXT_KEY(id))
      } catch {
        // ignore
      }
    }
    queryClient.clear()
  }, [queryClient, session])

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
      // With a saved context the app works offline: that is not an error.
      error: contextQuery.error && !offlineContext ? toSpanishError(contextQuery.error) : null,
    }
  }, [sessionLoaded, session, user, membership, contextQuery.isError, contextQuery.error, offlineContext, setActiveTenant, hasModule, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
