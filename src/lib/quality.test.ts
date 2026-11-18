import { describe, expect, it } from 'vitest'
import { dueInfo } from './quality'

const now = Date.parse('2026-11-18T12:00:00Z')
const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString()

describe('dueInfo', () => {
  it('flags tasks never done', () => expect(dueInfo(null, 30, now).overdue).toBe(true))
  it('is fine before the due date', () => expect(dueInfo(daysAgo(10), 30, now)).toMatchObject({ overdue: false, days: 20 }))
  it('is overdue after the due date', () => expect(dueInfo(daysAgo(35), 30, now)).toMatchObject({ overdue: true, days: -5 }))
})
