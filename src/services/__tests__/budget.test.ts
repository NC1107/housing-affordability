import { describe, expect, it } from 'vitest'
import { getHousingBudget, lenderMaxMonthlyHousing } from '../budget'
import { calculateFullMonthlyPayment, getAffordabilityTier, getCostTier, getEntryTier, getRentTier } from '../mortgage'
import { makeInputs } from './makeInputs'

describe('lenderMaxMonthlyHousing', () => {
  const gross = 10_000

  it.each([
    { debts: 0, expected: 2800, binding: 'front-end' },
    { debts: 400, expected: 2800, binding: 'front-end' },
    { debts: 800, expected: 2800, binding: 'tie at the crossover' },
    { debts: 801, expected: 2799, binding: 'back-end' },
    { debts: 1500, expected: 2100, binding: 'back-end' },
    { debts: 3599, expected: 1, binding: 'back-end' },
    { debts: 3600, expected: 0, binding: 'debts equal the back-end budget' },
    { debts: 5000, expected: 0, binding: 'debts exceed the back-end budget' },
  ])('returns $expected with $debts in debts ($binding)', ({ debts, expected }) => {
    expect(lenderMaxMonthlyHousing(gross, makeInputs({ monthlyDebts: debts }))).toBeCloseTo(expected, 8)
  })

  it('follows the DTI limits exactly', () => {
    const inputs = makeInputs({ frontDtiPct: 31, backDtiPct: 43, monthlyDebts: 1000 })
    expect(lenderMaxMonthlyHousing(12_345, inputs)).toBeCloseTo(Math.min(12_345 * 0.31, 12_345 * 0.43 - 1000), 8)
  })

  it('is never negative and the budget reflects that', () => {
    const inputs = makeInputs({ annualIncome: 60_000, monthlyDebts: 50_000 })
    const budget = getHousingBudget(inputs)!
    expect(budget.lenderMaxMonthly).toBe(0)
    expect(budget.comfortableMonthly).toBe(0)
  })
})

describe('tier boundaries', () => {
  const inputs = makeInputs({ annualIncome: 100_000 })
  const budget = getHousingBudget(inputs)!

  it('puts a cost exactly at the comfortable budget in affordable', () => {
    expect(getCostTier(budget.comfortableMonthly, inputs)).toBe('affordable')
    expect(getCostTier(budget.comfortableMonthly + 0.01, inputs)).toBe('stretch')
  })

  it('puts a cost exactly at the lender maximum in stretch', () => {
    expect(getCostTier(budget.lenderMaxMonthly, inputs)).toBe('stretch')
    expect(getCostTier(budget.lenderMaxMonthly + 0.01, inputs)).toBe('unaffordable')
  })

  it('has no stretch band when comfortable equals the lender maximum', () => {
    const capped = makeInputs({ annualIncome: 100_000, comfortPct: 50, frontDtiPct: 10 })
    const cappedBudget = getHousingBudget(capped)!
    expect(cappedBudget.comfortableMonthly).toBe(cappedBudget.lenderMaxMonthly)
    expect(getCostTier(cappedBudget.lenderMaxMonthly, capped)).toBe('affordable')
    expect(getCostTier(cappedBudget.lenderMaxMonthly + 0.01, capped)).toBe('unaffordable')
  })

  it('treats a zero cost as affordable and anything above a zero budget as unaffordable', () => {
    expect(getCostTier(0, inputs)).toBe('affordable')
    const broke = makeInputs({ annualIncome: 60_000, monthlyDebts: 5000 })
    expect(getCostTier(1, broke)).toBe('unaffordable')
  })

  it('is unknown without a cost or without income', () => {
    expect(getCostTier(null, inputs)).toBe('unknown')
    expect(getCostTier(1000, makeInputs({ annualIncome: null }))).toBe('unknown')
    expect(getCostTier(1000, makeInputs({ annualIncome: -5 }))).toBe('unknown')
  })
})

describe('getEntryTier with missing values', () => {
  const buy = makeInputs({ annualIncome: 100_000, tenure: 'buy' })
  const rent = makeInputs({ annualIncome: 100_000, tenure: 'rent' })

  it('ignores rent when buying and home value when renting', () => {
    expect(getEntryTier({ medianHomeValue: null, medianRent: 1000 }, buy)).toBe('unknown')
    expect(getEntryTier({ medianHomeValue: 150_000, medianRent: null }, rent)).toBe('unknown')
    expect(getEntryTier({ medianHomeValue: null, medianRent: null }, buy)).toBe('unknown')
    expect(getEntryTier({ medianHomeValue: null, medianRent: null }, rent)).toBe('unknown')
  })

  it('scores the value that matches the tenure', () => {
    expect(getEntryTier({ medianHomeValue: 150_000, medianRent: 99_999 }, buy)).toBe('affordable')
    expect(getEntryTier({ medianHomeValue: 99_999_999, medianRent: 1000 }, rent)).toBe('affordable')
  })
})

describe('rent tiers', () => {
  const inputs = makeInputs({ annualIncome: 100_000, tenure: 'rent' })

  it('do not depend on down payment, rate, term, tax, insurance or HOA', () => {
    const variants = [
      { assumedDownPct: 3 },
      { assumedDownPct: 50 },
      { interestRate: 0.1 },
      { interestRate: 20 },
      { loanTermYears: 15 as const },
      { propertyTaxRate: 3 },
      { annualInsurance: 9000 },
      { hoaMonthly: 800 },
    ]
    for (const rent of [900, 1800, 2400, 3200, 4500, 9000]) {
      const expected = getRentTier(rent, inputs)
      for (const variant of variants) expect(getRentTier(rent, { ...inputs, ...variant })).toBe(expected)
    }
  })
})

describe('cash flow downgrades for rent', () => {
  const base = makeInputs({ annualIncome: 100_000, tenure: 'rent', includeSpending: true })
  const takeHome = getHousingBudget(base)!.takeHome.takeHomeMonthly
  const rent = 1500
  const spendingLeaving = (remaining: number, debts = 0) => takeHome - rent - debts - remaining

  it('keeps an affordable rent when the cushion is above 25%', () => {
    expect(getRentTier(rent, { ...base, monthlySpending: spendingLeaving(takeHome * 0.3) })).toBe('affordable')
  })

  it('lowers an affordable rent to stretch at a 15% to 25% cushion', () => {
    expect(getRentTier(rent, { ...base, monthlySpending: spendingLeaving(takeHome * 0.2) })).toBe('stretch')
    expect(getRentTier(rent, { ...base, monthlySpending: spendingLeaving(takeHome * 0.151) })).toBe('stretch')
  })

  it('drops to unaffordable below a 15% cushion', () => {
    expect(getRentTier(rent, { ...base, monthlySpending: spendingLeaving(takeHome * 0.149) })).toBe('unaffordable')
    expect(getRentTier(rent, { ...base, monthlySpending: spendingLeaving(takeHome * 0.05) })).toBe('unaffordable')
  })

  it('never improves the tier as the cushion shrinks, so the stretch band keeps the smaller cushion', () => {
    const rank = { affordable: 0, stretch: 1, unaffordable: 2, unknown: 3 } as const
    let previous = 0
    for (let pct = 0.6; pct >= 0; pct -= 0.01) {
      const current = rank[getRentTier(rent, { ...base, monthlySpending: spendingLeaving(takeHome * pct) })]
      expect(current).toBeGreaterThanOrEqual(previous)
      previous = current
    }
  })

  it('keeps a stretch rent at a 15% cushion and drops it just under', () => {
    const budget = getHousingBudget(base)!
    const stretchRent = (budget.comfortableMonthly + budget.lenderMaxMonthly) / 2
    const spending = (remaining: number) => takeHome - stretchRent - remaining
    expect(getRentTier(stretchRent, { ...base, monthlySpending: spending(takeHome * 0.1501) })).toBe('stretch')
    expect(getRentTier(stretchRent, { ...base, monthlySpending: spending(takeHome * 0.1499) })).toBe('unaffordable')
  })

  it('counts monthly debts against the cushion', () => {
    const debts = 400
    const withDebts = { ...base, monthlyDebts: debts }
    expect(getRentTier(rent, { ...withDebts, monthlySpending: spendingLeaving(takeHome * 0.3, debts) })).toBe('affordable')
    expect(getRentTier(rent, { ...withDebts, monthlySpending: spendingLeaving(takeHome * 0.3, 0) })).toBe('stretch')
  })

  describe('with a small take-home where the $500 floor binds', () => {
    const small = makeInputs({ annualIncome: 24_000, tenure: 'rent', includeSpending: true, comfortPct: 50 })
    const smallTakeHome = getHousingBudget(small)!.takeHome.takeHomeMonthly
    const smallRent = 300

    it('requires at least $500 left over', () => {
      expect(smallTakeHome * 0.25).toBeLessThan(500)
      const spendingFor = (remaining: number) => smallTakeHome - smallRent - remaining
      expect(getRentTier(smallRent, { ...small, monthlySpending: spendingFor(500.01) })).toBe('affordable')
      expect(getRentTier(smallRent, { ...small, monthlySpending: spendingFor(499.99) })).toBe('unaffordable')
    })
  })

  it('skips the cushion rules when spending is zero, even with includeSpending on', () => {
    const wide = { ...base, monthlySpending: 0, comfortPct: 50, frontDtiPct: 100, backDtiPct: 100 }
    expect(getRentTier(takeHome * 0.5, wide)).toBe('affordable')
  })

  it('does not produce NaN for a tiny take-home', () => {
    const tiny = makeInputs({ annualIncome: 0.01, includeSpending: true, monthlySpending: 100 })
    expect(getCostTier(0, tiny)).toBe('unaffordable')
    expect(getCostTier(50, tiny)).toBe('unaffordable')
  })
})

describe('purchase cash flow', () => {
  it('lowers the tier when spending leaves less than the $500 floor', () => {
    const inputs = makeInputs({ annualIncome: 100_000, includeSpending: true, monthlySpending: 100 })
    const takeHome = getHousingBudget(inputs)!.takeHome.takeHomeMonthly
    const price = 150_000
    const housing = calculateFullMonthlyPayment(price, inputs).total
    expect(getAffordabilityTier(price, inputs)).toBe('affordable')
    expect(getAffordabilityTier(price, { ...inputs, monthlySpending: takeHome - housing - 300 })).toBe('unaffordable')
  })
})
