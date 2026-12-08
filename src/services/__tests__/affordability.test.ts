import { describe, it, expect } from 'vitest'
import {
  calculateComfortablePrice,
  calculateFullMonthlyPayment,
  calculateMaxHomePrice,
  getAffordabilityTier,
  getEffectiveMaxPrice,
  getEntryTier,
  getRentTier,
} from '../mortgage'
import { getHousingBudget } from '../budget'
import { makeInputs } from './makeInputs'

describe('calculateMaxHomePrice (lender maximum on gross income)', () => {
  it('returns a reasonable max price for median income', () => {
    const maxPrice = calculateMaxHomePrice(makeInputs({ annualIncome: 75000 }))
    expect(maxPrice).toBeGreaterThan(200000)
    expect(maxPrice).toBeLessThan(400000)
  })

  it('lands on the front-end limit of gross income', () => {
    const inputs = makeInputs({ annualIncome: 75000 })
    const { total } = calculateFullMonthlyPayment(calculateMaxHomePrice(inputs), inputs)
    expect(total / (75000 / 12)).toBeCloseTo(0.28, 2)
  })

  it('does not depend on state income tax', () => {
    const tx = calculateMaxHomePrice(makeInputs({ residenceState: 'TX' }))
    const ca = calculateMaxHomePrice(makeInputs({ residenceState: 'CA' }))
    expect(ca).toBe(tx)
  })

  it('returns 0 for zero or null income', () => {
    expect(calculateMaxHomePrice(makeInputs({ annualIncome: 0 }))).toBe(0)
    expect(calculateMaxHomePrice(makeInputs({ annualIncome: null }))).toBe(0)
  })

  it('lets the back-end limit bind once debts are large', () => {
    // $75k: front 28% = $1,750, back 36% = $2,250. With $1,000 debts the back limit leaves $1,250.
    const budget = getHousingBudget(makeInputs({ monthlyDebts: 1000 }))
    expect(budget?.lenderMaxMonthly).toBeCloseTo(1250, 5)
  })

  it('returns 0 when debts exceed the back-end budget', () => {
    expect(calculateMaxHomePrice(makeInputs({ annualIncome: 50000, monthlyDebts: 1500 }))).toBe(0)
  })

  it('rises with income, looser DTI and a bigger down payment', () => {
    expect(calculateMaxHomePrice(makeInputs({ annualIncome: 150000 }))).toBeGreaterThan(calculateMaxHomePrice(makeInputs({ annualIncome: 50000 })))
    expect(calculateMaxHomePrice(makeInputs({ frontDtiPct: 35, backDtiPct: 45 }))).toBeGreaterThan(calculateMaxHomePrice(makeInputs({ frontDtiPct: 25 })))
    expect(calculateMaxHomePrice(makeInputs({ assumedDownPct: 30 }))).toBeGreaterThan(calculateMaxHomePrice(makeInputs({ assumedDownPct: 5 })))
  })
})

describe('comfortable budget from take-home pay', () => {
  it('is comfortPct of estimated take-home pay', () => {
    const budget = getHousingBudget(makeInputs())!
    expect(budget.comfortableMonthly).toBeCloseTo(budget.takeHome.takeHomeMonthly * 0.3, 5)
    expect(budget.comfortableMonthly).toBeLessThan(budget.lenderMaxMonthly)
  })

  it('shrinks in a high-tax state while the lender maximum stays put', () => {
    const tx = getHousingBudget(makeInputs({ annualIncome: 150000, residenceState: 'TX' }))!
    const ca = getHousingBudget(makeInputs({ annualIncome: 150000, residenceState: 'CA' }))!
    expect(ca.comfortableMonthly).toBeLessThan(tx.comfortableMonthly)
    expect(ca.lenderMaxMonthly).toBe(tx.lenderMaxMonthly)
  })

  it('treats an unknown state as no state income tax', () => {
    const none = getHousingBudget(makeInputs({ residenceState: null }))!
    expect(none.stateTaxIncluded).toBe(false)
    expect(none.takeHome.state).toBe(0)
  })

  it('never exceeds the lender maximum', () => {
    const budget = getHousingBudget(makeInputs({ comfortPct: 50, monthlyDebts: 1500 }))!
    expect(budget.comfortableMonthly).toBeLessThanOrEqual(budget.lenderMaxMonthly)
  })

  it('changes with filing status', () => {
    const single = getHousingBudget(makeInputs({ annualIncome: 120000 }))!
    const married = getHousingBudget(makeInputs({ annualIncome: 120000, filingStatus: 'married_joint' }))!
    expect(married.takeHome.takeHomeMonthly).toBeGreaterThan(single.takeHome.takeHomeMonthly)
  })

  it('has no budget without income', () => {
    expect(getHousingBudget(makeInputs({ annualIncome: null }))).toBeNull()
  })

  it('gives a comfortable price below the lender price', () => {
    const inputs = makeInputs()
    expect(calculateComfortablePrice(inputs)).toBeGreaterThan(0)
    expect(calculateComfortablePrice(inputs)).toBeLessThan(calculateMaxHomePrice(inputs))
  })
})

describe('getEffectiveMaxPrice', () => {
  it('returns the lender max by default', () => {
    const inputs = makeInputs()
    expect(getEffectiveMaxPrice(inputs)).toBe(calculateMaxHomePrice(inputs))
  })

  it('returns the manual price when enabled', () => {
    expect(getEffectiveMaxPrice(makeInputs({ manualMaxPrice: 500000 }))).toBe(500000)
  })

  it('falls back to calculated when manual is null or 0', () => {
    const nullManual = makeInputs({ manualMaxPrice: null })
    const zeroManual = makeInputs({ manualMaxPrice: 0 })
    expect(getEffectiveMaxPrice(nullManual)).toBe(calculateMaxHomePrice(nullManual))
    expect(getEffectiveMaxPrice(zeroManual)).toBe(calculateMaxHomePrice(zeroManual))
  })

  it('returns null for no income', () => {
    expect(getEffectiveMaxPrice(makeInputs({ annualIncome: null }))).toBeNull()
  })
})

describe('getAffordabilityTier', () => {
  const inputs = makeInputs({ annualIncome: 100000 })
  const comfortable = calculateComfortablePrice(inputs)
  const lenderMax = calculateMaxHomePrice(inputs)

  it('affordable: within the comfortable budget', () => {
    expect(getAffordabilityTier(comfortable * 0.98, inputs)).toBe('affordable')
    expect(getAffordabilityTier(150000, inputs)).toBe('affordable')
  })

  it('stretch: above comfortable but within the lender maximum', () => {
    expect(getAffordabilityTier(comfortable * 1.05, inputs)).toBe('stretch')
    expect(getAffordabilityTier(lenderMax * 0.98, inputs)).toBe('stretch')
  })

  it('unaffordable: above the lender maximum', () => {
    expect(getAffordabilityTier(lenderMax * 1.05, inputs)).toBe('unaffordable')
    expect(getAffordabilityTier(800000, makeInputs({ annualIncome: 50000 }))).toBe('unaffordable')
  })

  it('a high-tax state turns an affordable home into a stretch', () => {
    const price = calculateComfortablePrice(makeInputs({ annualIncome: 150000, residenceState: 'CA' })) * 1.05
    expect(getAffordabilityTier(price, makeInputs({ annualIncome: 150000, residenceState: 'TX' }))).toBe('affordable')
    expect(getAffordabilityTier(price, makeInputs({ annualIncome: 150000, residenceState: 'CA' }))).toBe('stretch')
  })

  it('a custom comfort percentage moves the affordable boundary', () => {
    const price = comfortable * 1.1
    expect(getAffordabilityTier(price, inputs)).toBe('stretch')
    expect(getAffordabilityTier(price, { ...inputs, comfortPct: 40 })).toBe('affordable')
  })

  it('returns unknown for missing price or income', () => {
    expect(getAffordabilityTier(null, makeInputs())).toBe('unknown')
    expect(getAffordabilityTier(200000, makeInputs({ annualIncome: null }))).toBe('unknown')
    expect(getAffordabilityTier(200000, makeInputs({ annualIncome: 0 }))).toBe('unknown')
  })

  describe('cash flow downgrades (measured against take-home pay)', () => {
    const base = makeInputs({ annualIncome: 100000 })
    const takeHome = getHousingBudget(base)!.takeHome.takeHomeMonthly
    const price = 120000
    const housing = calculateFullMonthlyPayment(price, base).total

    it('does not downgrade when includeSpending is false', () => {
      expect(getAffordabilityTier(150000, { ...base, monthlySpending: 5000, includeSpending: false })).toBe('affordable')
    })

    it('downgrades to unaffordable when cash flow is negative', () => {
      const tight = makeInputs({ annualIncome: 60000, monthlySpending: 4000, includeSpending: true })
      expect(getAffordabilityTier(150000, tight)).toBe('unaffordable')
    })

    it('downgrades to unaffordable below the $500 cushion', () => {
      const spending = takeHome - housing - 300
      expect(getAffordabilityTier(price, { ...base, includeSpending: true, monthlySpending: spending })).toBe('unaffordable')
    })

    it('cascades affordable to stretch to unaffordable when the cushion is under 15%', () => {
      const spending = takeHome - housing - takeHome * 0.1
      expect(getAffordabilityTier(price, { ...base, includeSpending: true, monthlySpending: spending })).toBe('unaffordable')
    })

    it('lowers an affordable price to stretch when the cushion is between 15% and 25%', () => {
      const spending = takeHome - housing - takeHome * 0.2
      expect(getAffordabilityTier(price, { ...base, includeSpending: true, monthlySpending: spending })).toBe('stretch')
    })

    it('keeps affordable above a 25% cushion', () => {
      const spending = takeHome - housing - takeHome * 0.3
      expect(getAffordabilityTier(price, { ...base, includeSpending: true, monthlySpending: spending })).toBe('affordable')
    })

    it('keeps a stretch ZIP at a 15% cushion and drops it to unaffordable just under', () => {
      const stretchPrice = comfortable * 1.05
      const stretchHousing = calculateFullMonthlyPayment(stretchPrice, base).total
      const spendingFor = (cushion: number) => takeHome - stretchHousing - takeHome * cushion
      expect(getAffordabilityTier(stretchPrice, { ...base, includeSpending: true, monthlySpending: spendingFor(0.16) })).toBe('stretch')
      expect(getAffordabilityTier(stretchPrice, { ...base, includeSpending: true, monthlySpending: spendingFor(0.14) })).toBe('unaffordable')
    })
  })
})

describe('rent tiers', () => {
  const inputs = makeInputs({ annualIncome: 100000, tenure: 'rent' })
  const budget = getHousingBudget(inputs)!

  it('uses the same comfortable and lender limits as a purchase', () => {
    expect(getRentTier(budget.comfortableMonthly - 1, inputs)).toBe('affordable')
    expect(getRentTier(budget.comfortableMonthly + 1, inputs)).toBe('stretch')
    expect(getRentTier(budget.lenderMaxMonthly - 1, inputs)).toBe('stretch')
    expect(getRentTier(budget.lenderMaxMonthly + 1, inputs)).toBe('unaffordable')
  })

  it('is unknown without a rent value', () => {
    expect(getRentTier(null, inputs)).toBe('unknown')
  })

  it('getEntryTier follows the tenure', () => {
    const entry = { medianHomeValue: 900000, medianRent: 1500 }
    expect(getEntryTier(entry, inputs)).toBe('affordable')
    expect(getEntryTier(entry, { ...inputs, tenure: 'buy' })).toBe('unaffordable')
  })
})
