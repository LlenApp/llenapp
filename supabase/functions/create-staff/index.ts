// Creates a staff account (seller, admin, owner or station) for a company.
//
// Why an Edge Function: creating auth users needs the service role key, which
// must never reach the browser. The permission rules themselves stay in SQL:
// after creating the user we call upsert_tenant_member / set_member_pin with
// the CALLER's token, so the database decides whether they are allowed.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { z } from 'npm:zod@4'

const ALLOWED_ORIGIN_RE =
  /^https:\/\/([a-z0-9-]+\.)?(llenapp\.pages\.dev|llenapp\.com)$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i

function corsHeaders(req: Request) {
  const origin = req.headers.get('origin') ?? ''
  const allow = ALLOWED_ORIGIN_RE.test(origin) ? origin : 'https://llenapp.pages.dev'
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

const bodySchema = z
  .object({
    tenant_id: z.string().uuid(),
    full_name: z.string().trim().min(2).max(120),
    role: z.enum(['owner', 'admin', 'seller', 'station']),
    can_dispatch: z.boolean().default(false),
    pin: z.string().regex(/^\d{4}$/).optional(),
    // Optional sign-in (required for stations and admins/owners).
    email: z.string().trim().toLowerCase().email().max(120).optional(),
    password: z.string().min(8).max(72).optional(),
  })
  .refine((b) => !!b.email === !!b.password, { message: 'email and password go together' })
  .refine((b) => b.role === 'seller' || !!b.email, { message: 'this role needs email and password' })
  .refine((b) => b.role !== 'station' || !b.pin, { message: 'a station has no PIN' })

function json(req: Request, status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json' },
  })
}

function randomSecret(bytes = 24) {
  const buf = new Uint8Array(bytes)
  crypto.getRandomValues(buf)
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, 405, { error: 'Método no permitido' })

  const accessToken = /^Bearer (\S+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1]
  if (!accessToken) return json(req, 401, { error: 'Inicia sesión de nuevo' })

  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

  const parsed = bodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return json(req, 400, { error: 'Datos incompletos o inválidos' })
  const body = parsed.data

  // Client acting AS the caller (RLS and SQL permission checks apply).
  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false },
  })
  const { data: caller, error: callerError } = await asCaller.auth.getUser(accessToken)
  if (callerError || !caller.user) return json(req, 401, { error: 'Inicia sesión de nuevo' })

  // Early, friendly check (the SQL functions enforce it again).
  const { data: me } = await asCaller
    .from('tenant_members')
    .select('role')
    .eq('tenant_id', body.tenant_id)
    .eq('user_id', caller.user.id)
    .eq('is_active', true)
    .maybeSingle()
  if (!me || !['owner', 'admin'].includes(me.role)) {
    return json(req, 403, { error: 'Solo el dueño o un administrador puede agregar personal' })
  }
  if (body.role === 'owner' && me.role !== 'owner') {
    return json(req, 403, { error: 'Solo el dueño puede agregar otro dueño' })
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })

  // Staff that only uses the PIN gets an account nobody can sign in with.
  const email = body.email ?? `staff-${randomSecret(8)}@staff.invalid`
  const password = body.password ?? randomSecret(24)

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: body.full_name },
    app_metadata: { pin_only: !body.email },
  })
  if (createError || !created.user) {
    const taken = createError?.message?.toLowerCase().includes('already')
    return json(req, 400, { error: taken ? 'Ese correo ya está registrado' : 'No se pudo crear el usuario' })
  }
  const userId = created.user.id

  const rollback = async (message: string) => {
    await admin.auth.admin.deleteUser(userId)
    return json(req, 400, { error: message })
  }

  const { error: memberError } = await asCaller.rpc('upsert_tenant_member', {
    p_tenant_id: body.tenant_id,
    p_user_id: userId,
    p_role: body.role,
    p_can_dispatch: body.can_dispatch,
    p_is_active: true,
  })
  if (memberError) return rollback(memberError.message)

  if (body.pin) {
    const { error: pinError } = await asCaller.rpc('set_member_pin', {
      p_tenant_id: body.tenant_id,
      p_user_id: userId,
      p_pin: body.pin,
    })
    if (pinError) return rollback(pinError.message)
  }

  return json(req, 200, { user_id: userId })
})
