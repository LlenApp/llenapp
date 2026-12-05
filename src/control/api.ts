const STORAGE_KEY = 'llenapp-control-session'

export type ControlCredentials = {
  supabaseUrl: string
  anonKey: string
  secret: string
  clientOrigin: string
}

export function readControlSession(): ControlCredentials | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as ControlCredentials
  } catch {
    return null
  }
}

export function saveControlSession(creds: ControlCredentials | null) {
  try {
    if (!creds) sessionStorage.removeItem(STORAGE_KEY)
    else sessionStorage.setItem(STORAGE_KEY, JSON.stringify(creds))
  } catch {
    // Ignore storage failures
  }
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

async function signPayload(secret: string, timestamp: string, nonce: string, rawBody: string): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${timestamp}.${nonce}.${rawBody}`))
  return toHex(sig)
}

export async function callControl<T>(creds: ControlCredentials, payload: Record<string, unknown>): Promise<T> {
  const origin = new URL(creds.supabaseUrl).origin
  const rawBody = JSON.stringify(payload)
  const timestamp = String(Date.now())
  const nonce = crypto.randomUUID()
  const signature = await signPayload(creds.secret, timestamp, nonce, rawBody)

  const res = await fetch(`${origin}/functions/v1/control`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: creds.anonKey,
      'x-control-timestamp': timestamp,
      'x-control-nonce': nonce,
      'x-control-signature': signature,
    },
    body: rawBody,
  })

  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null
  if (!res.ok) {
    throw new Error(data?.error ?? `Error ${res.status} al conectar con la API de control.`)
  }
  return data as T
}
