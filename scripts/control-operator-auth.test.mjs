import { describe, expect, it, vi } from 'vitest'
import { authorizeOperator } from '../supabase/functions/control/operator-auth.ts'

const token = (claims) => 'header.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.signature'
const verified = token({ sub: 'operator', aal: 'aal2' })

describe('Control individual operator access', () => {
  it('rejects missing and unverified sessions before checking membership', async () => {
    const allowed = vi.fn()
    const denyToken = async () => null
    expect(await authorizeOperator(null, denyToken, allowed)).toBe(401)
    expect(await authorizeOperator('Bearer ' + verified, denyToken, allowed)).toBe(401)
    expect(allowed).not.toHaveBeenCalled()
  })

  it('requires matching subject, MFA and current membership', async () => {
    const verify = async () => 'operator'
    const allowed = vi.fn().mockResolvedValue(true)
    expect(await authorizeOperator('Bearer ' + token({ sub: 'operator', aal: 'aal1' }), verify, allowed)).toBe(403)
    expect(await authorizeOperator('Bearer ' + token({ sub: 'other', aal: 'aal2' }), verify, allowed)).toBe(403)
    expect(allowed).not.toHaveBeenCalled()
    expect(await authorizeOperator('Bearer ' + verified, verify, allowed)).toBe(200)
    expect(allowed).toHaveBeenCalledWith('operator')
    allowed.mockResolvedValue(false)
    expect(await authorizeOperator('Bearer ' + verified, verify, allowed)).toBe(403)
  })
})
