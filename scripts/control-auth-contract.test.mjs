import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const client = readFileSync('src/control/api.ts', 'utf8')
const edge = readFileSync('supabase/functions/control/index.ts', 'utf8')

describe('Control signed-request replay protection', () => {
  it('creates a unique nonce for every browser request', () => {
    expect(client).toContain('crypto.randomUUID()')
    expect(client).toContain("'x-control-nonce': nonce")
  })

  it('includes the nonce in the HMAC payload on both sides', () => {
    expect(client).toContain('${timestamp}.${nonce}.${rawBody}')
    expect(edge).toContain('${timestamp}.${nonce}.${rawBody}')
  })

  it('allows the nonce header through CORS and validates its UUID format', () => {
    expect(edge).toContain('x-control-timestamp, x-control-nonce, x-control-signature')
    expect(edge).toMatch(/x-control-nonce.*\?\? ''/)
    expect(edge).toMatch(/nonce\)\s*\|\|\s*!\(await verifyHmac/)
  })

  it('consumes the nonce through the shared database RPC before privileged actions', () => {
    const consume = edge.indexOf("admin.rpc('control_consume_request_nonce'")
    const firstPrivilegedAction = edge.indexOf("case 'overview':")
    expect(consume).toBeGreaterThan(-1)
    expect(firstPrivilegedAction).toBeGreaterThan(consume)
    expect(edge).toContain('nonceAccepted !== true')
  })
})
