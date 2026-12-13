import { describe, expect, it } from 'vitest'
import { homeSchema } from './homeSdui'

const base = { schemaVersion: 1, revision: 'a'.repeat(32) }
const notice = { type: 'notice', items: [{ text: 'Revisa la tasa', actionId: 'rate' }] }

describe('home SDUI', () => {
  it('accepts only version 1 and recognized sections', () => {
    expect(homeSchema.safeParse({ ...base, sections: [notice] }).success).toBe(true)
    expect(homeSchema.safeParse({ ...base, schemaVersion: 2, sections: [notice] }).success).toBe(false)
    expect(homeSchema.safeParse({ ...base, sections: [{ type: 'remote_component' }] }).success).toBe(false)
  })

  it('rejects arbitrary destinations and duplicate section types', () => {
    expect(homeSchema.safeParse({ ...base, sections: [
      { ...notice, items: [{ text: 'Revisa la tasa', actionId: '/panel/tasa' }] },
    ] }).success).toBe(false)
    expect(homeSchema.safeParse({ ...base, sections: [notice, notice] }).success).toBe(false)
  })
})
