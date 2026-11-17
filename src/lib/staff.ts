import { supabase } from './supabase'
import { toSpanishError } from './errors'

export type NewStaff = {
  tenant_id: string
  full_name: string
  role: 'owner' | 'admin' | 'seller' | 'station'
  can_dispatch: boolean
  pin?: string
  email?: string
  password?: string
}

/** Calls the create-staff Edge Function; throws a Spanish message on failure. */
export async function createStaff(input: NewStaff): Promise<string> {
  const { data, error } = await supabase.functions.invoke<{ user_id?: string; error?: string }>('create-staff', {
    body: input,
  })
  if (error) {
    // FunctionsHttpError carries the JSON body in error.context
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.json === 'function') {
      const body = (await ctx.json().catch(() => null)) as { error?: string } | null
      if (body?.error) throw new Error(body.error)
    }
    throw new Error(toSpanishError(error))
  }
  if (!data?.user_id) throw new Error(data?.error ?? 'No se pudo crear el usuario')
  return data.user_id
}
