import { describe, expect, it } from 'vitest'
import { calculateFullMonthlyPayment } from '../mortgage'
import { compareRentVsBuy } from '../rentVsBuy'
import { makeInputs } from './makeInputs'

const local = { propertyTaxRate: 1.5, annualInsurance: 2400 }

describe('compareRentVsBuy', () => {
  const inputs = makeInputs({ annualIncome: 142_000, cashForDownPayment: 60_000, currentRent: 2_400, propertyTaxRate: null, annualInsurance: null })

  it('totals principal and interest, local tax, insurance and mortgage insurance', () => {
    const { buy } = compareRentVsBuy(381_000, inputs, local, 2_500)
    expect(buy.total).toBeCloseTo(buy.principal + buy.tax + buy.insurance + buy.pmi + buy.hoa, 6)
    expect(buy.tax).toBeCloseTo((381_000 * 0.015) / 12, 6)
    expect(buy.insurance).toBe(200)
    expect(buy.pmi).toBeGreaterThan(0)
  })

  it('matches the payment service so the card and the table never disagree', () => {
    expect(compareRentVsBuy(381_000, inputs, local, null).buy.total).toBe(calculateFullMonthlyPayment(381_000, inputs, local).total)
  })

  it('compares with the current rent and the ZIP rent', () => {
    const result = compareRentVsBuy(381_000, inputs, local, 2_000)
    expect(result.vsCurrentRent?.rent).toBe(2_400)
    expect(result.vsCurrentRent?.difference).toBeCloseTo(result.buy.total - 2_400, 6)
    expect(result.vsCurrentRent?.ratio).toBeCloseTo(result.buy.total / 2_400, 6)
    expect(result.vsZipRent?.difference).toBeCloseTo(result.buy.total - 2_000, 6)
  })

  it('leaves out a comparison for a rent that is missing or zero', () => {
    const none = compareRentVsBuy(381_000, makeInputs({ currentRent: null }), local, null)
    expect(none.vsCurrentRent).toBeNull()
    expect(none.vsZipRent).toBeNull()
    expect(compareRentVsBuy(381_000, makeInputs({ currentRent: 0 }), local, 0).vsCurrentRent).toBeNull()
  })

  it('reports a price the cash cannot close', () => {
    expect(compareRentVsBuy(381_000, inputs, local, null).withinCash).toBe(true)
    const tooDear = compareRentVsBuy(1_500_000, inputs, local, null)
    expect(tooDear.withinCash).toBe(false)
    expect(tooDear.buy.shortfall).toBeGreaterThan(0)
  })

  it('uses the visitor overrides over local figures', () => {
    const own = makeInputs({ cashForDownPayment: 60_000, propertyTaxRate: 0.5, annualInsurance: 1200 })
    const { buy } = compareRentVsBuy(381_000, own, local, null)
    expect(buy.tax).toBeCloseTo((381_000 * 0.005) / 12, 6)
    expect(buy.insurance).toBe(100)
  })
})
