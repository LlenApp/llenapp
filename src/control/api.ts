import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export type ControlCredentials = {
  supabaseUrl: string
  anonKey: string
  clientOrigin: string
  client: SupabaseClient
}

export function createControlSession(): ControlCredentials {
  const configuredUrl = import.meta.env.VITE_SUPABASE_URL
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
  if (!configuredUrl || !anonKey) throw new Error('Falta configurar el proyecto de autenticación de Control.')
  const supabaseUrl = new URL(configuredUrl).origin
  return {
    supabaseUrl, anonKey, clientOrigin: 'https://llenapp.com',
    client: createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false },
    }),
  }
}

export async function callControl<T>(creds: ControlCredentials, payload: Record<string, unknown>): Promise<T> {
  const { data: { session }, error } = await creds.client.auth.getSession()
  if (error || !session) throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.')
  const functionName = import.meta.env.VITE_CONTROL_FUNCTION_NAME === 'control-v2' ? 'control-v2' : 'control'
  const res = await fetch(`${creds.supabaseUrl}/functions/v1/${functionName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: creds.anonKey,
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(payload),
  })
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null
  if (!res.ok) throw new Error(data?.error ?? `Error ${res.status} al conectar con Control.`)
  return data as T
}
