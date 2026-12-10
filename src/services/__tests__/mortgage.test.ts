import { describe, it, expect } from 'vitest'
import { calculateMonthlyPayment, calculateFullMonthlyPayment } from '../mortgage'
import { makeInputs } from './makeInputs'

// ─── calculateMonthlyPayment ─────────────────────────────────────────

describe('calculateMonthlyPayment', () => {
  it('calculates standard 30-year payment', () => {
    // $200,000 at 6.5% for 30 years ≈ $1,264/month
    const payment = calculateMonthlyPayment(200000, 6.5, 30)
    expect(payment).toBeCloseTo(1264.14, 0)
  })

  it('calculates standard 15-year payment', () => {
    const payment = calculateMonthlyPayment(200000, 6.5, 15)
    expect(payment).toBeCloseTo(1742.21, 0)
  })

  it('15-year has higher monthly but lower total cost than 30-year', () => {
    const monthly15 = calculateMonthlyPayment(200000, 6.5, 15)
    const monthly30 = calculateMonthlyPayment(200000, 6.5, 30)
    expect(monthly15).toBeGreaterThan(monthly30)
    expect(monthly15 * 15 * 12).toBeLessThan(monthly30 * 30 * 12)
  })

  it('returns 0 for zero principal', () => {
    expect(calculateMonthlyPayment(0, 6.5, 30)).toBe(0)
  })

  it('returns 0 for negative principal', () => {
    expect(calculateMonthlyPayment(-50000, 6.5, 30)).toBe(0)
  })

  it('handles zero interest rate (simple division)', () => {
    // $120,000 / (30 * 12) = $333.33/month
    const payment = calculateMonthlyPayment(120000, 0, 30)
    expect(payment).toBeCloseTo(333.33, 1)
  })

  it('handles very low interest rate', () => {
    const payment = calculateMonthlyPayment(200000, 0.5, 30)
    expect(payment).toBeGreaterThan(0)
    expect(payment).toBeLessThan(200000 / (30 * 12) * 1.5) // should be close to simple division
  })

  it('handles very high interest rate', () => {
    const payment = calculateMonthlyPayment(200000, 25, 30)
    expect(payment).toBeGreaterThan(4000)
  })
})

// ─── calculateFullMonthlyPayment ─────────────────────────────────────

describe('calculateFullMonthlyPayment', () => {
  it('includes all cost components', () => {
    const inputs = makeInputs({ hoaMonthly: 200 })
    const result = calculateFullMonthlyPayment(300000, inputs)

    expect(result.principal).toBeGreaterThan(0)
    expect(result.tax).toBeGreaterThan(0)
    expect(result.insurance).toBeCloseTo(125, 0) // $1500/12
    expect(result.pmi).toBe(0) // 20% down = no PMI
    expect(result.hoa).toBe(200)
    expect(result.total).toBeCloseTo(
      result.principal + result.tax + result.insurance + result.pmi + result.hoa,
      2
    )
  })

  it('no PMI when down payment >= 20%', () => {
    const result = calculateFullMonthlyPayment(300000, makeInputs({ assumedDownPct: 20 }))
    expect(result.pmi).toBe(0)
  })

  it('includes PMI when down payment < 20%', () => {
    const result = calculateFullMonthlyPayment(300000, makeInputs({ assumedDownPct: 10 }))
    expect(result.pmi).toBeGreaterThan(0)
    // PMI = loanAmount * 0.007 / 12 = 270000 * 0.007 / 12 ≈ $157.50
    expect(result.pmi).toBeCloseTo(157.5, 0)
  })

  it('PMI drops exactly at 20% boundary', () => {
    const at19 = calculateFullMonthlyPayment(300000, makeInputs({ assumedDownPct: 19 }))
    const at20 = calculateFullMonthlyPayment(300000, makeInputs({ assumedDownPct: 20 }))
    expect(at19.pmi).toBeGreaterThan(0)
    expect(at20.pmi).toBe(0)
  })

  it('higher down payment means lower principal payment', () => {
    const low = calculateFullMonthlyPayment(300000, makeInputs({ assumedDownPct: 5 }))
    const high = calculateFullMonthlyPayment(300000, makeInputs({ assumedDownPct: 40 }))
    expect(high.principal).toBeLessThan(low.principal)
  })

  it('property tax scales with home price', () => {
    const cheap = calculateFullMonthlyPayment(100000, makeInputs())
    const expensive = calculateFullMonthlyPayment(500000, makeInputs())
    expect(expensive.tax).toBeCloseTo(cheap.tax * 5, 0)
  })
})

describe('zero down payment', () => {
  it('finances the whole price, charges mortgage insurance and still needs closing costs', () => {
    const payment = calculateFullMonthlyPayment(300000, makeInputs({ assumedDownPct: 0, cashForDownPayment: null }))
    expect(payment.downPayment).toBe(0)
    expect(payment.loan).toBe(300000)
    expect(payment.cashNeeded).toBe(9000)
    expect(payment.pmi).toBeGreaterThan(0)
    expect(payment.total).toBeGreaterThan(calculateFullMonthlyPayment(300000, makeInputs({ assumedDownPct: 20 })).total)
  })
})
