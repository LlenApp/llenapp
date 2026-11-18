// Gives an existing company a new owner: creates the owner's login (needs
// the service role key, so it lives here) and then calls platform_set_owner
// with the CALLER's token, so the database checks the caller is platform admin.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { z } from 'npm:zod@4'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const bodySchema = z.object({
  tenant_id: z.string().uuid(),
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(120),
  password: z.string().min(8).max(72),
})

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'Método no permitido' })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json(401, { error: 'Inicia sesión de nuevo' })

  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

  const parsed = bodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return json(400, { error: 'Revisa el nombre, el correo y la contraseña (mínimo 8 caracteres)' })
  const body = parsed.data

  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  })
  const { data: caller } = await asCaller.auth.getUser()
  if (!caller?.user) return json(401, { error: 'Inicia sesión de nuevo' })

  // Friendly early check; platform_set_owner checks again in SQL.
  const { data: isAdmin } = await asCaller.from('platform_admins').select('user_id').eq('user_id', caller.user.id).maybeSingle()
  if (!isAdmin) return json(403, { error: 'Solo el administrador de la plataforma' })

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: body.email,
    password: body.password,
    email_confirm: true,
    user_metadata: { full_name: body.full_name },
  })
  if (createError || !created.user) {
    const taken = createError?.message?.toLowerCase().includes('already')
    return json(400, { error: taken ? 'Ese correo ya tiene una cuenta. Usa otro.' : 'No se pudo crear la cuenta' })
  }

  const { error: rpcError } = await asCaller.rpc('platform_set_owner', { p_tenant_id: body.tenant_id, p_user_id: created.user.id })
  if (rpcError) {
    await admin.auth.admin.deleteUser(created.user.id)
    return json(400, { error: rpcError.message })
  }
  return json(200, { owner_id: created.user.id })
})
