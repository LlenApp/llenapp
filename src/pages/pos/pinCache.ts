import type { PosSession } from './PinLock'

/**
 * Lets a seller unlock the shared device WITHOUT internet.
 *
 * After each online unlock we keep, on this device and only until that PIN
 * session expires (12 h), a slow PBKDF2 hash of the PIN and the session token.
 * Offline, the PIN is checked against those hashes and the same session comes
 * back, so the sales made offline stay in that seller's name.
 * Online, the server always decides (attempt limits, removed staff, new PINs).
 */
const KEY = (tenantId: string) => `llenapp-pos-pins:${tenantId}`
const FAILS_KEY = (tenantId: string) => `llenapp-pos-pin-fails:${tenantId}`
const ITERATIONS = 150_000
const MAX_FAILS = 5
const LOCK_MS = 5 * 60_000

type Entry = { session: PosSession; salt: string; hash: string }

const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const fromB64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

async function derive(pin: string, salt: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: ITERATIONS },
    key,
    256,
  )
  return toB64(new Uint8Array(bits))
}

function read(tenantId: string): Entry[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY(tenantId)) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return (parsed as Entry[]).filter((e) => new Date(e.session.expiresAt).getTime() > Date.now())
  } catch {
    return []
  }
}

function write(tenantId: string, entries: Entry[]) {
  try {
    if (entries.length === 0) localStorage.removeItem(KEY(tenantId))
    else localStorage.setItem(KEY(tenantId), JSON.stringify(entries))
  } catch {
    // Offline unlock is a convenience: without storage it just is not available.
  }
}

/** After an online unlock: remember this seller for offline unlocks. */
export async function rememberPin(tenantId: string, session: PosSession, pin: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hash = await derive(pin, salt)
  const others = read(tenantId).filter((e) => e.session.sellerId !== session.sellerId)
  write(tenantId, [...others, { session, salt: toB64(salt), hash }])
}

export function hasOfflinePins(tenantId: string) {
  return read(tenantId).length > 0
}

function recentFails(tenantId: string): number[] {
  try {
    const list = JSON.parse(localStorage.getItem(FAILS_KEY(tenantId)) ?? '[]')
    return Array.isArray(list) ? (list as number[]).filter((t) => Date.now() - t < LOCK_MS) : []
  } catch {
    return []
  }
}

export type OfflineUnlock =
  | { ok: true; session: PosSession }
  | { ok: false; reason: 'none' | 'invalid' | 'locked'; remaining?: number }

/** Checks the PIN on this device only. */
export async function unlockOffline(tenantId: string, pin: string): Promise<OfflineUnlock> {
  const entries = read(tenantId)
  if (entries.length === 0) return { ok: false, reason: 'none' }
  const fails = recentFails(tenantId)
  if (fails.length >= MAX_FAILS) return { ok: false, reason: 'locked' }

  for (const entry of entries) {
    if ((await derive(pin, fromB64(entry.salt))) === entry.hash) {
      try {
        localStorage.removeItem(FAILS_KEY(tenantId))
      } catch {
        // ignore
      }
      return { ok: true, session: entry.session }
    }
  }
  try {
    localStorage.setItem(FAILS_KEY(tenantId), JSON.stringify([...fails, Date.now()]))
  } catch {
    // ignore
  }
  return { ok: false, reason: 'invalid', remaining: Math.max(0, MAX_FAILS - fails.length - 1) }
}

/** On "Cerrar estación": forget everything; returns the tokens to revoke. */
export function forgetPins(tenantId: string): string[] {
  const tokens = read(tenantId).map((e) => e.session.token)
  write(tenantId, [])
  try {
    localStorage.removeItem(FAILS_KEY(tenantId))
  } catch {
    // ignore
  }
  return tokens
}
