import { describe, expect, it } from 'vitest'
import { formatUsd, formatVes, isRateStale, parseAmount } from './format'

describe('money format', () => {
  it('puts the sign before the currency', () => {
    expect(formatUsd(-2)).toBe('-$2,00')
    expect(formatVes(-1234.5)).toBe('-Bs 1.234,50')
  })
  it('formats positives the Venezuelan way', () => {
    expect(formatUsd(1234.5)).toBe('$1.234,50')
  })
  it('never shows -0', () => {
    expect(formatUsd(-0.001)).toBe('$0,00')
  })
  it('parses what people type', () => {
    expect(parseAmount('1.234,5')).toBe(1234.5)
    expect(parseAmount('12,5')).toBe(12.5)
    expect(Number.isNaN(parseAmount('abc'))).toBe(true)
  })
})

describe('BCV rate staleness', () => {
  it('accepts Friday rate on Saturday and Sunday', () => {
    expect(isRateStale('2026-11-27', '2026-11-28')).toBe(false) // Saturday
    expect(isRateStale('2026-11-27', '2026-11-29')).toBe(false) // Sunday
  })
  it('flags Thursday rate as stale on Saturday and Friday rate as stale on Monday', () => {
    expect(isRateStale('2026-11-26', '2026-11-28')).toBe(true)
    expect(isRateStale('2026-11-27', '2026-11-30')).toBe(true)
  })
})
