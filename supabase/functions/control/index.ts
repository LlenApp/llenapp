// Provider Control API Edge Function.
//
// Authenticates every request using HMAC-SHA256 with CONTROL_SECRET (never a
// Supabase user account), rejecting replayed timestamps (> 5 min skew), then
// executes the requested `control_*` RPC using the service_role key.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { z } from 'npm:zod@4'

const CONTROL_ORIGIN_RE =
  /^https:\/\/([a-z0-9-]+\.)?(llenapp-control\.pages\.dev|control\.llenapp\.com)$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i

function corsHeaders(req: Request) {
  const origin = req.headers.get('origin') ?? ''
  const allow = CONTROL_ORIGIN_RE.test(origin) ? origin : 'https://llenapp-control.pages.dev'
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-control-timestamp, x-control-signature',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

const MAX_SKEW_MS = 5 * 60_000
const FAIL_WINDOW_MS = 5 * 60_000
const MAX_FAILS_PER_WINDOW = 8
const failedByIp = new Map<string, { count: number; resetAt: number }>()

function getClientIp(req: Request) {
  return (req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for') ?? 'unknown').split(',')[0].trim()
}

function isRateLimited(ip: string): boolean {
  const entry = failedByIp.get(ip)
  if (!entry) return false
  if (Date.now() > entry.resetAt) {
    failedByIp.delete(ip)
    return false
  }
  return entry.count >= MAX_FAILS_PER_WINDOW
}

function recordFailure(ip: string) {
  const now = Date.now()
  const entry = failedByIp.get(ip)
  if (!entry || now > entry.resetAt) {
    failedByIp.set(ip, { count: 1, resetAt: now + FAIL_WINDOW_MS })
  } else {
    entry.count += 1
  }
}

const RESERVED_SLUGS = new Set([
  'login', 'entrar', 'recuperar', 'panel', 'pos', 'reparto', 'calidad', 'v', 'pedir', 'pedido',
  'sin-acceso', 'plataforma', 'control', 'admin', 'api', 'assets', 'precios',
  'privacidad', 'terminos', 'soporte', 'demo',
])

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]([a-z0-9-]{1,38}[a-z0-9])$/, 'Dirección web inválida (3 a 40 minúsculas, números o guiones)')
  .refine((s) => !RESERVED_SLUGS.has(s), 'Esa dirección web está reservada por el sistema')

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('overview') }),
  z.object({ action: z.literal('db_health') }),
  z.object({ action: z.literal('stats'), tenant_id: z.string().uuid(), days: z.number().int().min(1).max(120).optional() }),
  z.object({ action: z.literal('members'), tenant_id: z.string().uuid() }),
  z.object({
    action: z.literal('set_module'),
    tenant_id: z.string().uuid(),
    module_code: z.string().min(2).max(40),
    enabled: z.boolean(),
  }),
  z.object({
    action: z.literal('set_license'),
    tenant_id: z.string().uuid(),
    status: z.enum(['active', 'warning', 'suspended']),
    message: z.string().max(300).nullable().optional(),
    due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  }),
  z.object({
    action: z.literal('create_tenant'),
    company: z.object({
      name: z.string().trim().min(2).max(120),
      slug: slugSchema,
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
  }),
  z.object({
    action: z.literal('add_owner'),
    tenant_id: z.string().uuid(),
    full_name: z.string().trim().min(2).max(120),
    email: z.string().trim().toLowerCase().email().max(120),
    password: z.string().min(8).max(72),
  }),
  z.object({
    action: z.literal('remove_member'),
    tenant_id: z.string().uuid(),
    user_id: z.string().uuid(),
  }),
  z.object({
    action: z.literal('reset_tenant'),
    tenant_id: z.string().uuid(),
    confirm_slug: z.string().trim().toLowerCase(),
  }),
  z.object({
    action: z.literal('delete_tenant'),
    tenant_id: z.string().uuid(),
    confirm_slug: z.string().trim().toLowerCase(),
  }),
])

function json(req: Request, status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req), 'Content-Type': 'application/json' } })
}

function fromHex(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null
  const out = new Uint8Array(32)
  for (let i = 0; i < 32; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

async function verifyHmac(secret: string, timestamp: string, rawBody: string, signatureHex: string): Promise<boolean> {
  const ts = Number(timestamp)
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > MAX_SKEW_MS) return false
  const sigBytes = fromHex(signatureHex)
  if (!sigBytes) return false

  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  return crypto.subtle.verify('HMAC', key, sigBytes, enc.encode(`${timestamp}.${rawBody}`))
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, 405, { error: 'Método no permitido' })

  const ip = getClientIp(req)
  if (isRateLimited(ip)) {
    return json(req, 429, { error: 'Demasiados intentos fallidos. Espera 5 minutos.' })
  }

  const secret = Deno.env.get('CONTROL_SECRET')
  if (!secret || secret.length < 16) {
    return json(req, 500, { error: 'Falta configurar CONTROL_SECRET (mínimo 16 caracteres) en los secretos de Supabase.' })
  }

  const ts = req.headers.get('x-control-timestamp') ?? ''
  const sig = req.headers.get('x-control-signature') ?? ''
  const rawBody = await req.text()

  if (!(await verifyHmac(secret, ts, rawBody, sig))) {
    recordFailure(ip)
    return json(req, 401, { error: 'Clave maestra incorrecta o reloj desincronizado.' })
  }
  failedByIp.delete(ip)

  let rawJson: unknown = null
  try {
    rawJson = JSON.parse(rawBody)
  } catch {
    return json(req, 400, { error: 'JSON inválido' })
  }

  const parsed = actionSchema.safeParse(rawJson)
  if (!parsed.success) {
    const first = parsed.error.issues[0]?.message ?? 'Datos inválidos'
    return json(req, 400, { error: first })
  }
  const body = parsed.data

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  switch (body.action) {
    case 'overview': {
      const [ov, mods] = await Promise.all([admin.rpc('control_overview'), admin.rpc('control_modules')])
      if (ov.error) return json(req, 400, { error: ov.error.message })
      if (mods.error) return json(req, 400, { error: mods.error.message })
      return json(req, 200, { tenants: ov.data ?? [], modules: mods.data ?? [] })
    }
    case 'db_health': {
      const { data, error } = await admin.rpc('control_db_health')
      if (error) return json(req, 400, { error: error.message })
      return json(req, 200, data)
    }
    case 'stats': {
      const { data, error } = await admin.rpc('control_stats', { p_tenant_id: body.tenant_id, p_days: body.days ?? 30 })
      if (error) return json(req, 400, { error: error.message })
      return json(req, 200, data)
    }
    case 'members': {
      const { data, error } = await admin.rpc('control_tenant_members', { p_tenant_id: body.tenant_id })
      if (error) return json(req, 400, { error: error.message })
      return json(req, 200, { members: data ?? [] })
    }
    case 'set_module': {
      const { error } = await admin.rpc('control_set_module', {
        p_tenant_id: body.tenant_id,
        p_module_code: body.module_code,
        enabled: body.enabled,
      })
      if (error) return json(req, 400, { error: error.message })
      return json(req, 200, { ok: true })
    }
    case 'set_license': {
      const { error } = await admin.rpc('control_set_license', {
        p_tenant_id: body.tenant_id,
        p_status: body.status,
        p_message: body.message ?? null,
        p_due: body.due ?? null,
      })
      if (error) return json(req, 400, { error: error.message })
      return json(req, 200, { ok: true })
    }
    case 'create_tenant': {
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: body.owner.email,
        password: body.owner.password,
        email_confirm: true,
        user_metadata: { full_name: body.owner.full_name },
      })
      if (createError || !created.user) {
        const taken = createError?.message?.toLowerCase().includes('already')
        return json(req, 400, { error: taken ? 'Ese correo ya tiene una cuenta. Usa otro para el dueño.' : 'No se pudo crear la cuenta del dueño' })
      }
      const { data: tenantId, error: rpcError } = await admin.rpc('control_create_tenant', {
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
        return json(req, 400, { error: rpcError.message })
      }
      return json(req, 200, { tenant_id: tenantId, owner_id: created.user.id })
    }
    case 'add_owner': {
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: body.email,
        password: body.password,
        email_confirm: true,
        user_metadata: { full_name: body.full_name },
      })
      if (createError || !created.user) {
        const taken = createError?.message?.toLowerCase().includes('already')
        return json(req, 400, { error: taken ? 'Ese correo ya tiene una cuenta. Usa otro.' : 'No se pudo crear la cuenta' })
      }
      const { error: rpcError } = await admin.rpc('control_set_owner', {
        p_tenant_id: body.tenant_id,
        p_user_id: created.user.id,
      })
      if (rpcError) {
        await admin.auth.admin.deleteUser(created.user.id)
        return json(req, 400, { error: rpcError.message })
      }
      return json(req, 200, { owner_id: created.user.id })
    }
    case 'remove_member': {
      const { error } = await admin.rpc('control_remove_member', {
        p_tenant_id: body.tenant_id,
        p_user_id: body.user_id,
      })
      if (error) return json(req, 400, { error: error.message })
      return json(req, 200, { ok: true })
    }
    case 'reset_tenant':
    case 'delete_tenant': {
      const { data: row } = await admin.from('tenants').select('slug, settings').eq('id', body.tenant_id).maybeSingle()
      if (!row || row.slug !== body.confirm_slug) {
        return json(req, 400, { error: 'La dirección web escrita no coincide con la empresa.' })
      }
      const fn = body.action === 'reset_tenant' ? 'control_reset_tenant' : 'control_delete_tenant'
      const { data, error } = await admin.rpc(fn, { p_tenant_id: body.tenant_id })
      if (error) return json(req, 400, { error: error.message })

      if (body.action === 'reset_tenant') {
        // Guarantee starter defaults exist even if an older purge_tenant ran
        const { data: regs } = await admin.from('cash_registers').select('id').eq('tenant_id', body.tenant_id).limit(1)
        if (!regs?.length) {
          await admin.from('cash_registers').insert({ tenant_id: body.tenant_id, name: 'Caja principal' })
        }
        const { data: slots } = await admin.from('delivery_slots').select('id').eq('tenant_id', body.tenant_id).limit(1)
        if (!slots?.length) {
          await admin.from('delivery_slots').insert([
            { tenant_id: body.tenant_id, name: 'Mañana', sort_order: 1 },
            { tenant_id: body.tenant_id, name: 'Tarde', sort_order: 2 },
          ])
        }
        // Mark clean go-live cutoff so AuditPage opens at 0 records for the new client
        const nextSettings = {
          ...((row.settings as Record<string, unknown> | null) ?? {}),
          audit_reset_at: new Date().toISOString(),
        }
        await admin.from('tenants').update({ settings: nextSettings }).eq('id', body.tenant_id)
      }
      return json(req, 200, { removed: data })
    }
  }
})
