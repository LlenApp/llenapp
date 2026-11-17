import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const rawUrl = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!rawUrl || !anonKey) {
  throw new Error(
    'Faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY. Copia .env.example a .env.local y complétalo.',
  )
}

// Only the origin is valid. A pasted "https://<ref>.supabase.co/rest/v1/"
// would make every auth call 404, so drop any path.
const url = new URL(rawUrl).origin

// Only the public (anon/publishable) key lives in the browser. RLS protects the data.
export const supabase = createClient<Database>(url, anonKey, {
  auth: { persistSession: true, autoRefreshToken: true },
})
