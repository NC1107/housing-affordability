import { describe, expect, it } from 'vitest'
import { annualAppreciation, breakEvenLine, breakEvenMissingReason, DEFAULT_BREAK_EVEN, estimateBreakEven, formatBreakEvenSpan, type BreakEven, type BreakEvenInput } from '../breakEven'
import { makeInputs } from './makeInputs'

/** Zero rate, no closing, tax, insurance, upkeep, growth or opportunity cost, so only the selling cost separates the two sides. */
const frictionless = {
  inputs: makeInputs({ interestRate: 0, closingCostPct: 0, propertyTaxRate: 0, annualInsurance: 0, assumedDownPct: 20 }),
  assumptions: { maintenancePct: 0, sellingCostPct: 5, rentGrowthPct: 0, otherCostGrowthPct: 0, opportunityRatePct: 0 },
}

function run(overrides: Partial<BreakEvenInput> = {}) {
  return estimateBreakEven({ price: 360_000, inputs: frictionless.inputs, local: undefined, monthlyRent: 750, appreciation5yrPct: 0, assumptions: frictionless.assumptions, ...overrides })
}

const months = (result: BreakEven) => (result.kind === 'months' ? result.months : Infinity)

describe('estimateBreakEven', () => {
  it('worked example: a 5% selling cost on 360,000 is 18,000, repaid by 750 a month of rent in 24 months', () => {
    expect(run()).toMatchObject({ kind: 'months', months: 24 })
  })

  it('reports the first month itself, so a quick break-even is never rounded to a year', () => {
    expect(run({ monthlyRent: 1_000_000 })).toMatchObject({ kind: 'months', months: 1 })
    const quick = run({ monthlyRent: 1_100 })
    expect(months(quick)).toBeGreaterThan(12)
    expect(months(quick)).toBeLessThan(24)
  })

  it('worked example: 1.2% property tax costs 360 a month, more than 300 of rent, so buying never catches up', () => {
    const inputs = makeInputs({ ...frictionless.inputs, propertyTaxRate: 1.2 })
    const result = run({ inputs, monthlyRent: 300 })
    expect(result).toEqual(expect.objectContaining({ kind: 'not-within-horizon', horizonYears: 15 }))
    expect(breakEvenLine(result)).toBe('Renting stays cheaper for 15+ years')
  })

  it('states months under two years and whole years, rounded up, from two years on', () => {
    expect(breakEvenLine(run())).toBe('Buying beats renting after about 2 years')
    expect(breakEvenLine(run({ monthlyRent: 1_000_000 }))).toBe('Buying beats renting after about 1 month')
    expect(breakEvenLine(run({ monthlyRent: 1_100 }))).toMatch(/after about 1\d months$/)
  })

  it('never shows fewer than the true time', () => {
    expect(formatBreakEvenSpan(17)).toBe('17 months')
    expect(formatBreakEvenSpan(23)).toBe('23 months')
    expect(formatBreakEvenSpan(24)).toBe('2 years')
    expect(formatBreakEvenSpan(25)).toBe('3 years')
    expect(formatBreakEvenSpan(36)).toBe('3 years')
  })

  it('reports missing data instead of guessing', () => {
    expect(run({ monthlyRent: null }).kind).toBe('no-rent')
    expect(run({ monthlyRent: 0 }).kind).toBe('no-rent')
    expect(run({ price: 0 }).kind).toBe('no-price')
    expect(breakEvenLine(run({ monthlyRent: null }))).toBe('Buying vs renting: -')
    expect(breakEvenLine(run({ price: 0 }))).toBe('Buying vs renting: -')
    expect(breakEvenMissingReason('no-rent')).toContain('median rent')
  })

  it('does not estimate when the cash cannot close the purchase', () => {
    const inputs = makeInputs({ ...frictionless.inputs, cashForDownPayment: 1_000 })
    expect(run({ inputs }).kind).toBe('short-cash')
  })

  it('appreciation and faster rent growth each pull the break-even earlier', () => {
    const base = { inputs: makeInputs({ ...frictionless.inputs, propertyTaxRate: 1.2 }), monthlyRent: 450 }
    const flat = run(base)
    expect(months(run({ ...base, appreciation5yrPct: 20 }))).toBeLessThan(months(flat))
    expect(months(run({ ...base, assumptions: { ...frictionless.assumptions, rentGrowthPct: 5 } }))).toBeLessThan(months(flat))
  })

  it('counts the cash tied up: a higher opportunity rate pushes the break-even later', () => {
    const base = { monthlyRent: 1_000, assumptions: { ...frictionless.assumptions, opportunityRatePct: 0 } }
    const costly = { ...base, assumptions: { ...base.assumptions, opportunityRatePct: 15, sellingCostPct: 5 } }
    expect(months(run(costly))).toBeGreaterThan(months(run(base)))
  })

  it('gives a plausible answer at the app defaults', () => {
    const inputs = makeInputs({ propertyTaxRate: null, annualInsurance: null })
    const result = estimateBreakEven({ price: 400_000, inputs, local: { propertyTaxRate: 1, annualInsurance: 1800 }, monthlyRent: 2_400, appreciation5yrPct: 20 })
    expect(months(result)).toBeGreaterThanOrEqual(3 * 12)
    expect(months(result)).toBeLessThanOrEqual(12 * 12)
  })
})

describe('estimateBreakEven, hand-checked cases', () => {
  /** Zero down on 120,000 at 0 percent: the loan payment is 120,000 / 360 = 333.33 and the monthly gap to a 300 rent is 33.33. */
  const zeroDown = { price: 120_000, appreciation5yrPct: 0, monthlyRent: 300 }
  const zeroDownInputs = makeInputs({ ...frictionless.inputs, assumedDownPct: 0 })
  const zeroDownAssumptions = { ...frictionless.assumptions, sellingCostPct: 1 }

  it('zero down adds 70 a month of mortgage insurance (0.7 percent of 120,000 a year): the gap is 103.33, so 230m beats 1,200 at month 6', () => {
    const result = estimateBreakEven({ ...zeroDown, inputs: zeroDownInputs, local: undefined, assumptions: zeroDownAssumptions })
    expect(result).toMatchObject({ kind: 'months', months: 6 })
  })

  it('invests the monthly gap: with rent 200 the gap is 203.33 and 130m beats 1,200 at month 10, but at 5 percent a month the savings outgrow the equity', () => {
    const plain = estimateBreakEven({ ...zeroDown, monthlyRent: 200, inputs: zeroDownInputs, local: undefined, assumptions: zeroDownAssumptions })
    expect(plain).toMatchObject({ kind: 'months', months: 10 })
    const invested = estimateBreakEven({
      ...zeroDown,
      monthlyRent: 200,
      inputs: zeroDownInputs,
      local: undefined,
      assumptions: { ...zeroDownAssumptions, opportunityRatePct: (1.05 ** 12 - 1) * 100 },
    })
    expect(invested.kind).toBe('not-within-horizon')
  })

  it('breaks even in the first month when selling is free and the loan payment is below the rent', () => {
    const result = estimateBreakEven({ ...zeroDown, monthlyRent: 1_000, inputs: zeroDownInputs, local: undefined, assumptions: { ...zeroDownAssumptions, sellingCostPct: 0 } })
    expect(result).toMatchObject({ kind: 'months', months: 1 })
    expect(breakEvenLine(result)).toBe('Buying beats renting after about 1 month')
  })

  it('a 15 year term pays 1,600 a month on 288,000: 54,000 + 1,600m meets 72,000 + 600m at month 18', () => {
    const inputs = makeInputs({ ...frictionless.inputs, loanTermYears: 15 })
    expect(run({ inputs, monthlyRent: 1_000 })).toMatchObject({ kind: 'months', months: 18 })
  })

  it('stops paying the loan once the term ends, so a 15 year loan with 100 rent only breaks even in month 180', () => {
    const inputs = makeInputs({ ...frictionless.inputs, loanTermYears: 15 })
    const result = run({ inputs, monthlyRent: 100, assumptions: { ...frictionless.assumptions, horizonYears: 20 } })
    expect(result).toMatchObject({ kind: 'months', months: 180 })
  })

  it('reports never when the horizon is cut short', () => {
    expect(run({ assumptions: { ...frictionless.assumptions, horizonYears: 1 } })).toMatchObject({ kind: 'not-within-horizon', horizonYears: 1 })
  })

  it('handles a 100 percent down payment, where there is no loan at all', () => {
    const inputs = makeInputs({ ...frictionless.inputs, assumedDownPct: 100 })
    const result = run({ inputs, monthlyRent: 5_000 })
    expect(result.kind).toBe('months')
  })
})

describe('annualAppreciation', () => {
  it('annualises the 5-year change', () => {
    expect(annualAppreciation((1.03 ** 5 - 1) * 100, DEFAULT_BREAK_EVEN).pct).toBeCloseTo(3, 9)
  })

  it('holds a runaway or collapsing change inside the bounds and says so', () => {
    expect(annualAppreciation(100, DEFAULT_BREAK_EVEN)).toEqual({ pct: 6, isDefault: false, capped: true })
    expect(annualAppreciation(-40, DEFAULT_BREAK_EVEN)).toEqual({ pct: 0, isDefault: false, capped: true })
  })

  it('falls back to the stated default and flags it when the ZIP has no figure', () => {
    expect(annualAppreciation(null, DEFAULT_BREAK_EVEN)).toEqual({ pct: 3, isDefault: true, capped: false })
    expect(annualAppreciation(Number.NaN, DEFAULT_BREAK_EVEN).isDefault).toBe(true)
  })
})
