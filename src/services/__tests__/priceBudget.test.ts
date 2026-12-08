import { describe, expect, it } from 'vitest'
import { getHousingBudget } from '../budget'
import { calculateComfortablePrice, calculateFullMonthlyPayment, calculateMaxHomePrice } from '../mortgage'
import { makeInputs } from './makeInputs'

describe('full monthly payment fixture', () => {
  it('matches a hand-computed $300,000 purchase with 20% down', () => {
    const result = calculateFullMonthlyPayment(300_000, makeInputs({ hoaMonthly: 75 }))
    expect(result.principal).toBeCloseTo(1516.96, 2)
    expect(result.tax).toBeCloseTo(275, 8)
    expect(result.insurance).toBeCloseTo(125, 8)
    expect(result.pmi).toBe(0)
    expect(result.hoa).toBe(75)
    expect(result.total).toBeCloseTo(1516.96 + 275 + 125 + 75, 2)
  })

  it('matches a hand-computed $300,000 purchase with 10% down and PMI', () => {
    const result = calculateFullMonthlyPayment(300_000, makeInputs({ assumedDownPct: 10 }))
    expect(result.principal).toBeCloseTo(1706.58, 2)
    expect(result.pmi).toBeCloseTo(157.5, 8)
    expect(result.total).toBeCloseTo(1706.58 + 275 + 125 + 157.5, 2)
  })
})

describe('PMI at the 20% boundary', () => {
  const price = 400_000

  it('charges PMI at 19.99% and none at 20%', () => {
    expect(calculateFullMonthlyPayment(price, makeInputs({ assumedDownPct: 19.99 })).pmi).toBeGreaterThan(0)
    expect(calculateFullMonthlyPayment(price, makeInputs({ assumedDownPct: 20 })).pmi).toBe(0)
  })

  it('never raises the monthly cost as the down payment grows', () => {
    let previous = Infinity
    for (let down = 3; down <= 50; down += 0.25) {
      const total = calculateFullMonthlyPayment(price, makeInputs({ assumedDownPct: down })).total
      expect(total).toBeLessThanOrEqual(previous)
      previous = total
    }
  })

  it('never lowers the maximum price as the down payment grows', () => {
    let previous = 0
    for (let down = 3; down <= 50; down += 1) {
      const max = calculateMaxHomePrice(makeInputs({ annualIncome: 120_000, assumedDownPct: down }))
      expect(max).toBeGreaterThanOrEqual(previous)
      previous = max
    }
  })
})

describe('price for a monthly budget round trip', () => {
  const downs = [3, 19.99, 20, 50]
  const rates = [0.1, 6.5, 20]
  const terms = [15, 30] as const
  const extras = [
    { label: 'no extras', hoaMonthly: 0, annualInsurance: 1500 },
    { label: 'HOA', hoaMonthly: 450, annualInsurance: 1500 },
    { label: 'high insurance', hoaMonthly: 0, annualInsurance: 12_000 },
  ]

  for (const assumedDownPct of downs) {
    for (const interestRate of rates) {
      for (const loanTermYears of terms) {
        for (const extra of extras) {
          it(`lands on the budget at ${assumedDownPct}% down, ${interestRate}% for ${loanTermYears}y, ${extra.label}`, () => {
            const inputs = makeInputs({
              annualIncome: 150_000,
              assumedDownPct,
              interestRate,
              loanTermYears,
              hoaMonthly: extra.hoaMonthly,
              annualInsurance: extra.annualInsurance,
            })
            const budget = getHousingBudget(inputs)!
            for (const [price, monthly] of [
              [calculateMaxHomePrice(inputs), budget.lenderMaxMonthly],
              [calculateComfortablePrice(inputs), budget.comfortableMonthly],
            ] as const) {
              expect(price).toBeGreaterThan(0)
              expect(calculateFullMonthlyPayment(price - 1, inputs).total).toBeLessThanOrEqual(monthly)
              expect(calculateFullMonthlyPayment(price + 1, inputs).total).toBeGreaterThan(monthly)
            }
          })
        }
      }
    }
  }

  it('returns 0 when insurance and HOA alone exceed the budget', () => {
    const inputs = makeInputs({ annualIncome: 60_000, annualInsurance: 60_000 })
    expect(calculateMaxHomePrice(inputs)).toBe(0)
    expect(calculateComfortablePrice(inputs)).toBe(0)
  })

  it('caps the price at forty times income, so a low rate or large cash is not clipped at ten', () => {
    const inputs = makeInputs({
      annualIncome: 50_000,
      assumedDownPct: 50,
      interestRate: 0.1,
      propertyTaxRate: 0,
      annualInsurance: 0,
      frontDtiPct: 100,
      backDtiPct: 100,
    })
    expect(calculateMaxHomePrice(inputs)).toBe(2_000_000)
  })

  it('is monotonic in income', () => {
    let previous = 0
    for (let income = 10_000; income <= 400_000; income += 10_000) {
      const max = calculateMaxHomePrice(makeInputs({ annualIncome: income }))
      expect(max).toBeGreaterThanOrEqual(previous)
      previous = max
    }
  })
})
