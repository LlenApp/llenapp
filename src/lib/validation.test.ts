import { describe, expect, it } from 'vitest'
import { personNameSchema, sanitizePersonName, sanitizeVePhone, vePhoneSchema } from './validation'

describe('personName validation', () => {
  it('accepts Spanish names with accents and ñ', () => {
    expect(personNameSchema.safeParse('María José Peña').success).toBe(true)
    expect(personNameSchema.safeParse('Ángel Núñez').success).toBe(true)
  })

  it('rejects symbols, punctuation, and digits', () => {
    expect(personNameSchema.safeParse('Juan @Perez').success).toBe(false)
    expect(personNameSchema.safeParse('Ana. Maria!').success).toBe(false)
    expect(personNameSchema.safeParse('Carlos 123').success).toBe(false)
    expect(personNameSchema.safeParse('A').success).toBe(false)
  })

  it('sanitizes symbols and digits as user types', () => {
    expect(sanitizePersonName('  José! @123   Pérez-López?')).toBe('José PérezLópez')
  })
})

describe('vePhone validation', () => {
  it('strips letters and caps at 11 digits', () => {
    expect(sanitizeVePhone('0412abc123456789')).toBe('04121234567')
    expect(sanitizeVePhone('+58 414-765 4321')).toBe('04147654321')
  })

  it('requires leading 0 and exact 11 digits with valid prefix', () => {
    expect(vePhoneSchema.safeParse('04121234567').success).toBe(true)
    expect(vePhoneSchema.safeParse('04241234567').success).toBe(true)
    expect(vePhoneSchema.safeParse('4121234567').success).toBe(false)
    expect(vePhoneSchema.safeParse('0412123456').success).toBe(false)
    expect(vePhoneSchema.safeParse('09991234567').success).toBe(false)
  })
})
