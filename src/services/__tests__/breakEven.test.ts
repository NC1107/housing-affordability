import { describe, expect, it } from 'vitest'
import { annualAppreciation, breakEvenLine, DEFAULT_BREAK_EVEN, estimateBreakEven, type BreakEven, type BreakEvenInput } from '../breakEven'
import { makeInputs } from './makeInputs'

/** Zero rate, no closing, tax, insurance, upkeep, growth or opportunity cost, so only the selling cost separates the two sides. */
const frictionless = {
  inputs: makeInputs({ interestRate: 0, closingCostPct: 0, propertyTaxRate: 0, annualInsurance: 0, assumedDownPct: 20 }),
  assumptions: { maintenancePct: 0, sellingCostPct: 5, rentGrowthPct: 0, otherCostGrowthPct: 0, opportunityRatePct: 0 },
}

function run(overrides: Partial<BreakEvenInput> = {}) {
  return estimateBreakEven({ price: 360_000, inputs: frictionless.inputs, local: undefined, monthlyRent: 750, appreciation5yrPct: 0, assumptions: frictionless.assumptions, ...overrides })
}

const years = (result: BreakEven) => (result.kind === 'years' ? result.years : Infinity)

describe('estimateBreakEven', () => {
  it('worked example: a 5% selling cost on 360,000 is 18,000, repaid by 750 a month of rent in 24 months', () => {
    expect(run()).toMatchObject({ kind: 'years', years: 2 })
  })

  it('rounds to whole years and never reports zero', () => {
    expect(run({ monthlyRent: 760 })).toMatchObject({ kind: 'years', years: 2 })
    expect(run({ monthlyRent: 450 })).toMatchObject({ kind: 'years', years: 3 })
    expect(run({ monthlyRent: 1_000_000 })).toMatchObject({ kind: 'years', years: 1 })
  })

  it('worked example: 1.2% property tax costs 360 a month, more than 300 of rent, so buying never catches up', () => {
    const inputs = makeInputs({ ...frictionless.inputs, propertyTaxRate: 1.2 })
    const result = run({ inputs, monthlyRent: 300 })
    expect(result).toEqual(expect.objectContaining({ kind: 'not-within-horizon', horizonYears: 15 }))
    expect(breakEvenLine(result)).toBe('Buying does not beat renting here within 15 years')
  })

  it('states the line for a break-even in years', () => {
    expect(breakEvenLine(run())).toBe('Buying beats renting here after about 2 years')
    expect(breakEvenLine(run({ monthlyRent: 1_500 }))).toBe('Buying beats renting here after about 1 year')
  })

  it('reports missing data instead of guessing', () => {
    expect(run({ monthlyRent: null }).kind).toBe('no-rent')
    expect(run({ monthlyRent: 0 }).kind).toBe('no-rent')
    expect(run({ price: 0 }).kind).toBe('no-price')
    expect(breakEvenLine(run({ monthlyRent: null }))).toContain('median rent')
  })

  it('does not estimate when the cash cannot close the purchase', () => {
    const inputs = makeInputs({ ...frictionless.inputs, cashForDownPayment: 1_000 })
    expect(run({ inputs }).kind).toBe('short-cash')
  })

  it('appreciation and faster rent growth each pull the break-even earlier', () => {
    const base = { inputs: makeInputs({ ...frictionless.inputs, propertyTaxRate: 1.2 }), monthlyRent: 450 }
    const flat = run(base)
    expect(years(run({ ...base, appreciation5yrPct: 20 }))).toBeLessThan(years(flat))
    expect(years(run({ ...base, assumptions: { ...frictionless.assumptions, rentGrowthPct: 5 } }))).toBeLessThan(years(flat))
  })

  it('counts the cash tied up: a higher opportunity rate pushes the break-even later', () => {
    const base = { monthlyRent: 1_000, assumptions: { ...frictionless.assumptions, opportunityRatePct: 0 } }
    const costly = { ...base, assumptions: { ...base.assumptions, opportunityRatePct: 15, sellingCostPct: 5 } }
    expect(years(run(costly))).toBeGreaterThan(years(run(base)))
  })

  it('gives a plausible answer at the app defaults', () => {
    const inputs = makeInputs({ propertyTaxRate: null, annualInsurance: null })
    const result = estimateBreakEven({ price: 400_000, inputs, local: { propertyTaxRate: 1, annualInsurance: 1800 }, monthlyRent: 2_400, appreciation5yrPct: 20 })
    expect(years(result)).toBeGreaterThanOrEqual(3)
    expect(years(result)).toBeLessThanOrEqual(12)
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
