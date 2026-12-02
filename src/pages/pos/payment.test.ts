import { describe, expect, it } from 'vitest'
import { changeRounding, roundedVesOptions, splitChange, suggestedAmount, summarize, type PaymentRow } from './payment'

const row = (method: PaymentRow['method'], amount: string, reference = ''): PaymentRow => ({
  id: 1,
  method,
  amount,
  reference,
})

describe('summarize', () => {
  it('mixes Bs and USD at the frozen rate', () => {
    const s = summarize([row('cash_ves', '50'), row('cash_usd', '1')], 0.8, 100)
    expect(s.paidUsd).toBeCloseTo(1.5)
    expect(s.excessUsd).toBeCloseTo(0.7)
    expect(s.remainingUsd).toBe(0)
    expect(s.hasCash).toBe(true)
  })

  it('accepts Venezuelan decimal comma', () => {
    expect(summarize([row('card', '1.234,50')], 12.345, 100).remainingUsd).toBe(0)
  })

  it('flags a mobile payment without reference', () => {
    expect(summarize([row('mobile_payment', '100')], 1, 100).missingReference).toBe(true)
    expect(summarize([row('mobile_payment', '100', '123456')], 1, 100).missingReference).toBe(false)
  })

  it('reports what is still missing', () => {
    expect(summarize([row('cash_usd', '1')], 2.5, 100).remainingUsd).toBeCloseTo(1.5)
  })
})

describe('suggestedAmount', () => {
  it('rounds up so the sale is never short', () => {
    expect(suggestedAmount('card', 1 / 3, 236.4587)).toBe('78,82')
    expect(suggestedAmount('cash_usd', 2.001, 100)).toBe('2,01')
  })
})

describe('rounded change in Bs', () => {
  it('measures how far the handed-out change is from what is owed, in USD', () => {
    // Owed Bs 80 at 120: Bs 90 is 0,0833 USD more, Bs 70 the same less.
    const owed = 80 / 120
    expect(changeRounding(owed, 0, 80, 120)).toBe(0)
    expect(changeRounding(owed, 0, 90, 120)).toBeCloseTo(10 / 120, 6)
    expect(changeRounding(owed, 0, 70, 120)).toBeCloseTo(-10 / 120, 6)
    // Bs 98,78 → Bs 100 at 932,09 is less than a cent of a dollar: always allowed.
    expect(changeRounding(98.78 / 932.09, 0, 100, 932.09)).toBe(0)
  })

  it('offers round amounts within the allowed difference', () => {
    expect(roundedVesOptions(98.78, 932.09)).toEqual([100])
    expect(roundedVesOptions(41.2, 932.09)).toEqual([45, 50, 100])
    expect(roundedVesOptions(41.2, 100)).toEqual([45, 50])
    expect(roundedVesOptions(0, 100)).toEqual([])
  })
})

describe('splitChange', () => {
  it('gives dollars first and the rest in Bs', () => {
    expect(splitChange(3.4, 3, 100)).toEqual({ usd: 3, ves: 40 })
  })
  it('never gives more dollars than the excess', () => {
    expect(splitChange(0.7, 5, 100)).toEqual({ usd: 0.7, ves: 0 })
  })
})
