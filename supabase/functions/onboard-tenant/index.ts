// Onboards a new company: creates the owner's account (needs the service
// role key, so it lives here) and then calls onboard_tenant with the
// CALLER's token, so the database checks that the caller is platform admin.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { z } from 'npm:zod@4'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const bodySchema = z.object({
  company: z.object({
    name: z.string().trim().min(2).max(120),
    slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$/),
    legal_name: z.string().trim().max(160).optional(),
    tax_id: z.string().trim().max(20).optional(),
    phone: z.string().trim().max(20).optional(),
    address: z.string().trim().max(300).optional(),
  }),
  owner: z.object({
    full_name: z.string().trim().min(2).max(120),
    email: z.string().trim().toLowerCase().email().max(120),
    password: z.string().min(8).max(72),
  }),
  plan: z.enum(['base', 'pro']),
  template: z.enum(['water_plant', 'none']).default('none'),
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
  if (!parsed.success) return json(400, { error: 'Datos incompletos o inválidos' })
  const body = parsed.data

  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  })
  const { data: caller } = await asCaller.auth.getUser()
  if (!caller?.user) return json(401, { error: 'Inicia sesión de nuevo' })

  // Friendly early check; onboard_tenant checks again in SQL.
  const { data: isAdmin } = await asCaller.from('platform_admins').select('user_id').eq('user_id', caller.user.id).maybeSingle()
  if (!isAdmin) return json(403, { error: 'Solo el administrador de la plataforma puede dar de alta empresas' })

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: body.owner.email,
    password: body.owner.password,
    email_confirm: true,
    user_metadata: { full_name: body.owner.full_name },
  })
  if (createError || !created.user) {
    const taken = createError?.message?.toLowerCase().includes('already')
    return json(400, { error: taken ? 'Ese correo ya tiene una cuenta. Usa otro para el dueño.' : 'No se pudo crear la cuenta del dueño' })
  }

  const { data: tenantId, error: rpcError } = await asCaller.rpc('onboard_tenant', {
    p_name: body.company.name,
    p_slug: body.company.slug,
    p_owner_user_id: created.user.id,
    p_plan: body.plan,
    p_legal_name: body.company.legal_name ?? null,
    p_tax_id: body.company.tax_id ?? null,
    p_phone: body.company.phone ?? null,
    p_address: body.company.address ?? null,
    p_template: body.template === 'none' ? null : body.template,
  })
  if (rpcError) {
    await admin.auth.admin.deleteUser(created.user.id)
    return json(400, { error: rpcError.message })
  }

  return json(200, { tenant_id: tenantId, owner_id: created.user.id })
})
