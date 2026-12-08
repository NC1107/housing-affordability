import { describe, expect, it } from 'vitest'
import type { LocalCostTables } from '../../shared/dataContract'
import { effectiveCosts, FALLBACK_LOCAL_COSTS, resolveLocalCosts, withLocalCosts } from '../localCosts'
import { calculateComfortablePrice, calculateFullMonthlyPayment, getAffordabilityTier } from '../mortgage'
import { classifyEntries } from '../tiers'
import { makeInputs } from './makeInputs'

const tables: LocalCostTables = {
  stateInsurance: { TX: 2864, OH: 1116 },
  stateTaxRate: { TX: 1.49, OH: 1.31 },
  nationalInsurance: 1737,
  nationalTaxRate: 0.94,
  insuranceSource: { name: 'NAIC', url: 'https://example.test', license: 'test', year: 2023 },
}

describe('local cost resolution', () => {
  it('prefers the county rate and takes insurance from the state', () => {
    expect(resolveLocalCosts({ state: 'TX', propertyTaxRate: 1.62 }, tables)).toEqual({ propertyTaxRate: 1.62, annualInsurance: 2864 })
  })

  it('falls back from county to state to the national figure', () => {
    expect(resolveLocalCosts({ state: 'OH' }, tables).propertyTaxRate).toBe(1.31)
    expect(resolveLocalCosts({ state: 'ZZ' }, tables)).toEqual({ propertyTaxRate: 0.94, annualInsurance: 1737 })
    expect(resolveLocalCosts({}, undefined)).toEqual(FALLBACK_LOCAL_COSTS)
  })

  it('lets the visitor override either figure', () => {
    const local = { propertyTaxRate: 1.62, annualInsurance: 2864 }
    expect(effectiveCosts(makeInputs({ propertyTaxRate: null, annualInsurance: null }), local)).toEqual(local)
    expect(effectiveCosts(makeInputs({ propertyTaxRate: 0.5, annualInsurance: null }), local)).toEqual({ propertyTaxRate: 0.5, annualInsurance: 2864 })
  })

  it('attaches resolved figures to every record', () => {
    const [a, b] = withLocalCosts([{ zip: '77002', state: 'TX', propertyTaxRate: 1.62 }, { zip: '43207', state: 'OH' }], tables)
    expect([a.annualInsurance, b.propertyTaxRate]).toEqual([2864, 1.31])
  })
})

describe('local costs in payments and tiers', () => {
  const inputs = makeInputs({ propertyTaxRate: null, annualInsurance: null, annualIncome: 90_000 })

  it('charges a Houston-style rate more tax and insurance than a flat national one', () => {
    const houston = calculateFullMonthlyPayment(300_000, inputs, { propertyTaxRate: 1.62, annualInsurance: 2864 })
    const flat = calculateFullMonthlyPayment(300_000, inputs, FALLBACK_LOCAL_COSTS)
    expect(houston.tax).toBeCloseTo((300_000 * 0.0162) / 12, 6)
    expect(houston.insurance).toBeCloseTo(2864 / 12, 6)
    expect(houston.total).toBeGreaterThan(flat.total)
  })

  it('moves a ZIP between tiers because of its own county rate', () => {
    const lowCosts = { propertyTaxRate: 0.4, annualInsurance: 1100 }
    const highCosts = { propertyTaxRate: 2.4, annualInsurance: 3000 }
    const price = calculateComfortablePrice(inputs, lowCosts) - 1_000
    const low = getAffordabilityTier(price, inputs, lowCosts)
    const high = getAffordabilityTier(price, inputs, highCosts)
    expect(low).toBe('affordable')
    expect(high).not.toBe('affordable')
  })

  it('classifies a batch with each ZIP at its own local costs', () => {
    const price = calculateComfortablePrice(inputs, { propertyTaxRate: 0.4, annualInsurance: 1100 }) - 1_000
    const entries = [
      { zip: '1', lat: 0, lon: 0, medianHomeValue: price, medianRent: null, propertyTaxRate: 0.4, annualInsurance: 1100 },
      { zip: '2', lat: 0, lon: 0, medianHomeValue: price, medianRent: null, propertyTaxRate: 2.4, annualInsurance: 3000 },
    ]
    const { tierByZip } = classifyEntries(entries, inputs)
    expect(tierByZip.get('1')).toBe('affordable')
    expect(tierByZip.get('2')).not.toBe('affordable')
  })
})
