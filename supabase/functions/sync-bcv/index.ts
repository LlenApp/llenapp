// Syncs the official BCV USD exchange rate on demand for authenticated plant
// owners/admins. Tries BCV's official HTML page first (parsing <div id="dolar">
// and Fecha Valor), falling back to ve.dolarapi.com/v1/dolares/oficial when
// BCV's origin blocks foreign cloud IPs or serves an incomplete TLS chain.
import { createClient } from 'jsr:@supabase/supabase-js@2'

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

function json(req: Request, status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), 'Content-Type': 'application/json' },
  })
}

function parseVenezuelanNumber(text: string): number {
  const clean = text.trim()
  const normalized = clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean
  return Number(normalized)
}

function parseBcvHtml(html: string): { rateDate: string; rate: number } {
  const dolar = html.match(/id=["']dolar["'][\s\S]*?<strong[^>]*>\s*([0-9.,]+)\s*<\/strong>/i)
  if (!dolar) throw new Error('No se encontró el valor USD en BCV')
  const rate = Math.round(parseVenezuelanNumber(dolar[1]) * 10000) / 10000
  if (!Number.isFinite(rate) || rate <= 1 || rate >= 1e9) throw new Error('Tasa inválida en BCV')
  const date = html.match(/Fecha\s+Valor[\s\S]{0,300}?content=["'](\d{4}-\d{2}-\d{2})/i)
  if (!date) throw new Error('No se encontró Fecha Valor en BCV')
  return { rateDate: date[1], rate }
}

async function fetchOfficialRate(): Promise<{ rateDate: string; rate: number }[]> {
  const results: { rateDate: string; rate: number }[] = []

  // 1. Direct BCV page (often includes next business day's "Fecha Valor" on Friday evening)
  try {
    const res = await fetch('https://www.bcv.org.ve/', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LlenApp-BCV/1.0)' },
      signal: AbortSignal.timeout(8_000),
    })
    if (res.ok) {
      results.push(parseBcvHtml(await res.text()))
    }
  } catch {
    // Expected when BCV's Sectigo intermediate cert or geoblock triggers in Deno
  }

  // 2. Official BCV mirror (current day's active BCV rate)
  try {
    const res = await fetch('https://ve.dolarapi.com/v1/dolares/oficial', {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8_000),
    })
    if (res.ok) {
      const data = await res.json()
      const rate = Math.round(Number(data?.promedio) * 10000) / 10000
      const dateStr = typeof data?.fechaActualizacion === 'string' ? data.fechaActualizacion.slice(0, 10) : ''
      if (Number.isFinite(rate) && rate > 1 && rate < 1e9 && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        if (!results.some((r) => r.rateDate === dateStr)) {
          results.push({ rateDate: dateStr, rate })
        }
      }
    }
  } catch {
    // Ignore mirror failure if direct succeeded
  }

  if (results.length === 0) {
    throw new Error('No fue posible conectar con el BCV en este momento. Puedes fijar la tasa manualmente.')
  }
  return results
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, 405, { error: 'Método no permitido' })

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return json(req, 401, { error: 'Inicia sesión de nuevo' })

  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  })
  const { data: caller, error: callerErr } = await asCaller.auth.getUser()
  if (callerErr || !caller.user) return json(req, 401, { error: 'Inicia sesión de nuevo' })

  const { data: memberships } = await asCaller
    .from('tenant_members')
    .select('role')
    .eq('user_id', caller.user.id)
    .eq('is_active', true)
  if (!memberships?.some((m) => m.role === 'owner' || m.role === 'admin')) {
    return json(req, 403, { error: 'Solo el dueño o un administrador puede sincronizar la tasa.' })
  }

  try {
    const rates = await fetchOfficialRate()
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } })
    for (const r of rates) {
      const { error } = await admin.rpc('ingest_bcv_rate', {
        p_rate_date: r.rateDate,
        p_rate_ves: r.rate,
      })
      if (error) return json(req, 400, { error: error.message })
    }
    const latest = rates.sort((a, b) => b.rateDate.localeCompare(a.rateDate))[0]
    return json(req, 200, { synced: rates.length, latest })
  } catch (err) {
    return json(req, 502, { error: (err as Error).message })
  }
})
