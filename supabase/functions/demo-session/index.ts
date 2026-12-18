// Opens the public demo: returns a session of the shared visitor account of the
// demo plant ("demo-llenapp"), so /demo shows the real panel, POS and portal.
//
// Why an Edge Function: minting a session needs the service role. The session is
// created from a one-time magic-link token, never from a password, so a visitor who
// changes the password cannot lock others out. Each call also puts the account's
// email back and removes any second factor a visitor enrolled.
//
// What the visitor may do is enforced in SQL (migration 20261218200000): it cannot
// change the company, its staff or its modules, and the plant is reset every night.
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2'

const ALLOWED_ORIGIN_RE =
  /^https:\/\/([a-z0-9-]+\.)?(llenapp\.pages\.dev|llenapp\.com)$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i

// Non-deliverable addresses: these accounts never receive email.
const VISITOR_EMAIL = 'visitante@demo.invalid'
const SELLER_EMAIL = 'vendedora@demo.invalid'

function corsHeaders(req: Request) {
  const origin = req.headers.get('origin') ?? ''
  const allow = ALLOWED_ORIGIN_RE.test(origin) ? origin : 'https://llenapp.com'
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

function json(req: Request, status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req), 'Content-Type': 'application/json' } })
}

function randomSecret(bytes = 24) {
  const buf = new Uint8Array(bytes)
  crypto.getRandomValues(buf)
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** HMAC of the caller's IP with the service key: enough to rate-limit, impossible to reverse. */
async function ipHash(req: Request, secret: string) {
  const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`demo-session:${ip}`))
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('')
}

async function createAccount(admin: SupabaseClient, email: string, fullName: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: randomSecret(24),
    email_confirm: true,
    user_metadata: { full_name: fullName },
    app_metadata: { demo: true, pin_only: email === SELLER_EMAIL },
  })
  if (error || !data.user) throw new Error(`create ${email}: ${error?.message ?? 'no user'}`)
  return data.user.id
}

/** Undo what a visitor may have changed on the shared account itself. */
async function heal(admin: SupabaseClient, userId: string) {
  const { data } = await admin.auth.admin.getUserById(userId)
  if (data.user && data.user.email !== VISITOR_EMAIL) {
    await admin.auth.admin.updateUserById(userId, { email: VISITOR_EMAIL, email_confirm: true })
  }
  const { data: factors } = await admin.auth.admin.mfa.listFactors({ userId })
  for (const factor of factors?.factors ?? []) {
    await admin.auth.admin.mfa.deleteFactor({ id: factor.id, userId })
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, 405, { error: 'Método no permitido' })

  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  try {
    const { data: begin, error: beginError } = await admin.rpc('demo_begin', { p_ip_hash: await ipHash(req, serviceKey) })
    if (beginError) throw new Error(`demo_begin: ${beginError.message}`)
    if (!begin?.ok) {
      return json(req, 429, { error: 'Abriste la demo muchas veces seguidas. Espera unos minutos e inténtalo de nuevo.' })
    }
    if (!begin.tenant_id) return json(req, 503, { error: 'La planta de prueba no está disponible en este momento.' })

    const visitorId: string = begin.visitor_user_id ?? (await createAccount(admin, VISITOR_EMAIL, 'Visitante de la demo'))
    if (!begin.provisioned) {
      // First visit ever: create the demo seller too and link both accounts to the demo plant.
      const sellerId = begin.seller_user_id ?? (await createAccount(admin, SELLER_EMAIL, 'María (vendedora)'))
      const { error: provisionError } = await admin.rpc('demo_provision', { p_visitor: visitorId, p_seller: sellerId })
      if (provisionError) throw new Error(`demo_provision: ${provisionError.message}`)
    }
    await heal(admin, visitorId)

    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: 'magiclink', email: VISITOR_EMAIL })
    if (linkError || !link.properties?.hashed_token) throw new Error(`generateLink: ${linkError?.message ?? 'no token'}`)

    const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data: verified, error: verifyError } = await anon.auth.verifyOtp({ type: 'magiclink', token_hash: link.properties.hashed_token })
    if (verifyError || !verified.session) throw new Error(`verifyOtp: ${verifyError?.message ?? 'no session'}`)

    return json(req, 200, {
      access_token: verified.session.access_token,
      refresh_token: verified.session.refresh_token,
      tenant_id: begin.tenant_id,
    })
  } catch (error) {
    console.error('demo-session', error instanceof Error ? error.message : error)
    return json(req, 500, { error: 'No se pudo abrir la demo. Inténtalo de nuevo en un momento.' })
  }
})
