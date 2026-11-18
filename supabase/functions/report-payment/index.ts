// Customer reports a payment for an order ("Ya pagué") with an optional
// proof image. Public endpoint: the signed tracking link is the permission.
//
// Steps: check the signed link -> validate the file (real type by its first
// bytes, max 5 MB) -> store it in the private bucket -> record the report.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const MAX_BYTES = 5 * 1024 * 1024

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}

/** Detects the real file type from its first bytes (never trust the name). */
function sniff(bytes: Uint8Array): { ext: string; mime: string } | null {
  const b = (i: number) => bytes[i]
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return { ext: 'jpg', mime: 'image/jpeg' }
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47) return { ext: 'png', mime: 'image/png' }
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to))
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp' }
  if (ascii(0, 4) === '%PDF') return { ext: 'pdf', mime: 'application/pdf' }
  if (ascii(4, 8) === 'ftyp' && /heic|heix|mif1|msf1/.test(ascii(8, 12))) return { ext: 'heic', mime: 'image/heic' }
  return null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json(405, { error: 'Método no permitido' })

  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return json(400, { error: 'Datos incompletos' })
  }

  const orderId = String(form.get('order_id') ?? '')
  const signature = String(form.get('signature') ?? '')
  const method = String(form.get('method') ?? '')
  const amount = Number(String(form.get('amount') ?? '').replace(/\./g, '').replace(',', '.'))
  const reference = String(form.get('reference') ?? '').trim()
  const file = form.get('file')

  if (!/^[0-9a-f-]{36}$/i.test(orderId) || !/^[0-9a-f]{24}$/.test(signature)) return json(400, { error: 'Enlace de pedido no válido' })
  if (!['mobile_payment', 'usdt'].includes(method)) return json(400, { error: 'Forma de pago no válida' })
  if (!Number.isFinite(amount) || amount <= 0) return json(400, { error: 'Escribe el monto que pagaste' })
  if (reference && !/^[0-9A-Za-z-]{4,40}$/.test(reference)) return json(400, { error: 'La referencia no es válida' })
  if (!reference && !(file instanceof File)) return json(400, { error: 'Escribe la referencia o sube el comprobante' })

  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  // The signed link must be valid before touching storage.
  const { data: order } = await admin.from('orders').select('id, tenant_id, status').eq('id', orderId).maybeSingle()
  const { data: publicOrder } = await admin.rpc('get_public_order', { p_order_id: orderId, p_signature: signature })
  if (!order || !publicOrder) return json(403, { error: 'Enlace de pedido no válido' })

  let proofPath: string | null = null
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_BYTES) return json(400, { error: 'El archivo pesa más de 5 MB. Envía una captura más liviana.' })
    const bytes = new Uint8Array(await file.arrayBuffer())
    const kind = sniff(bytes)
    if (!kind) return json(400, { error: 'Sube una foto (JPG, PNG, WEBP, HEIC) o un PDF' })
    proofPath = `${order.tenant_id}/${order.id}/${crypto.randomUUID()}.${kind.ext}`
    const { error: uploadError } = await admin.storage.from('payment-proofs').upload(proofPath, bytes, {
      contentType: kind.mime,
      upsert: false,
    })
    if (uploadError) return json(500, { error: 'No se pudo guardar el comprobante. Intenta de nuevo.' })
  }

  const { data: reportId, error: rpcError } = await admin.rpc('submit_payment_report', {
    p_order_id: orderId,
    p_signature: signature,
    p_method: method,
    p_amount: amount,
    p_reference: reference || null,
    p_proof_path: proofPath,
  })
  if (rpcError) {
    if (proofPath) await admin.storage.from('payment-proofs').remove([proofPath])
    return json(400, { error: rpcError.message })
  }

  return json(200, { report_id: reportId })
})
