import { describe, expect, it } from 'vitest'
import { calculateFullMonthlyPayment, calculateMaxHomePrice, financePurchase, getAffordabilityTier, getPriceLimits, MIN_DOWN_PCT, maxPriceForCash } from '../mortgage'
import { createTierClassifier } from '../tiers'
import { makeInputs } from './makeInputs'

const withCash = (cash: number | null, extra = {}) => makeInputs({ annualIncome: 120_000, cashForDownPayment: cash, ...extra })

describe('cash for down payment', () => {
  it('splits cash into closing costs first and a down payment second', () => {
    const f = financePurchase(300_000, withCash(60_000))
    expect(f.closingCosts).toBe(9_000)
    expect(f.downPayment).toBe(51_000)
    expect(f.downPct).toBeCloseTo(17, 6)
    expect(f.loan).toBe(249_000)
    expect(f.cashNeeded).toBe(60_000)
    expect(f.shortfall).toBe(0)
  })

  it('derives the percent from cash and price, and never touches the cash itself', () => {
    const inputs = withCash(25_000)
    const small = financePurchase(200_000, inputs)
    const large = financePurchase(400_000, inputs)
    expect(small.downPct).toBeGreaterThan(large.downPct)
    expect(inputs.cashForDownPayment).toBe(25_000)
  })

  it('assumes a fixed percent and caps nothing while no cash is entered', () => {
    const inputs = withCash(null)
    const f = financePurchase(500_000, inputs)
    expect(f.downPct).toBe(20)
    expect(f.shortfall).toBe(0)
    expect(maxPriceForCash(inputs)).toBe(Infinity)
  })

  it('caps the price where closing costs plus the smallest down payment use all the cash', () => {
    const inputs = withCash(25_000)
    const cap = maxPriceForCash(inputs)
    expect(cap).toBeCloseTo(25_000 / ((3 + MIN_DOWN_PCT) / 100), 6)
    expect(financePurchase(cap, inputs).shortfall).toBeCloseTo(0, 6)
    expect(financePurchase(cap + 1000, inputs).shortfall).toBeGreaterThan(0)
  })

  it('limits the lender maximum to what the cash can close and says so', () => {
    const rich = withCash(null, { annualIncome: 300_000 })
    const poor = withCash(25_000, { annualIncome: 300_000 })
    expect(calculateMaxHomePrice(poor)).toBeLessThan(calculateMaxHomePrice(rich))
    expect(calculateMaxHomePrice(poor)).toBe(Math.round(maxPriceForCash(poor)))
    expect(getPriceLimits(poor)?.cashLimited).toBe(true)
    expect(getPriceLimits(rich)?.cashLimited).toBe(false)
  })

  it('does not cap a price the income already limits', () => {
    const inputs = withCash(500_000)
    expect(getPriceLimits(inputs)?.cashLimited).toBe(false)
    expect(calculateMaxHomePrice(inputs)).toBeLessThan(maxPriceForCash(inputs))
  })

  it('marks a price above the cash cap unaffordable whatever the income', () => {
    const inputs = withCash(25_000, { annualIncome: 400_000 })
    const cap = maxPriceForCash(inputs)
    expect(getAffordabilityTier(cap - 1000, inputs)).toBe('affordable')
    expect(getAffordabilityTier(cap + 1000, inputs)).toBe('unaffordable')
  })

  it('leaves no stretch band when cash, not income, is the limit', () => {
    const inputs = withCash(25_000, { annualIncome: 400_000 })
    const limits = getPriceLimits(inputs)!
    expect(limits.affordableMax).toBe(limits.stretchMax)
  })

  it('charges PMI while the derived down payment is under 20 percent and drops it above', () => {
    const inputs = withCash(100_000)
    expect(calculateFullMonthlyPayment(500_000, inputs).pmi).toBeGreaterThan(0)
    expect(calculateFullMonthlyPayment(250_000, inputs).pmi).toBe(0)
  })

  it('keeps payments rising with price so limits can be found by search', () => {
    const inputs = withCash(60_000)
    let previous = 0
    for (let price = 50_000; price <= 1_000_000; price += 5_000) {
      if (financePurchase(price, inputs).shortfall > 0) break
      const total = calculateFullMonthlyPayment(price, inputs).total
      expect(total).toBeGreaterThanOrEqual(previous)
      previous = total
    }
  })

  it('classifies ZIPs against the cash cap through the batch classifier', () => {
    const inputs = withCash(25_000, { annualIncome: 400_000 })
    const classify = createTierClassifier(inputs)
    expect(classify({ medianHomeValue: 300_000, medianRent: null })).toBe('affordable')
    expect(classify({ medianHomeValue: 600_000, medianRent: null })).toBe('unaffordable')
  })
})
