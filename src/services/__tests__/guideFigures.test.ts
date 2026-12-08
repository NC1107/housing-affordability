import { describe, expect, it } from 'vitest'
import type { HousingRecord, LocalCostTables } from '../../shared/dataContract'
import { DEFAULT_AFFORDABILITY } from '../defaults'
import { computeGuideFigures } from '../guideFigures'

const tables: LocalCostTables = {
  stateInsurance: { TX: 4000, OH: 1200 },
  stateTaxRate: { TX: 1.6, OH: 1.4, HI: 0.3 },
  nationalInsurance: 2000,
  nationalTaxRate: 1,
  insuranceSource: { name: 'NAIC', url: 'https://example.com', license: 'Public', year: 2022 },
}

const record = (zip: string, state: string, value: number, rent: number): HousingRecord => ({
  zip, lat: 0, lon: 0, state, medianHomeValue: value, medianRent: rent,
})

const records = [
  record('10001', 'TX', 150_000, 1000),
  record('10002', 'TX', 300_000, 1500),
  record('10003', 'OH', 450_000, 1800),
  record('10004', 'OH', 900_000, 3000),
]

describe('computeGuideFigures', () => {
  const figures = computeGuideFigures(records, tables)

  it('counts ZIPs with a rent only once in the ZIP total and apart from the ZIPs with a home value', () => {
    const withRentOnly: HousingRecord = { zip: '10005', lat: 0, lon: 0, state: 'OH', medianHomeValue: null, medianRent: 900 }
    const mixed = computeGuideFigures([...records, withRentOnly], tables)
    expect(mixed.zipCount).toBe(5)
    expect(mixed.zipsWithValue).toBe(4)
  })

  it('splits every ZIP into exactly one tier', () => {
    const { shareAffordable, shareStretch, shareOutOfReach } = figures.example
    expect(shareAffordable + shareStretch + shareOutOfReach).toBeCloseTo(1)
  })

  it('orders the example budget from comfortable to lender maximum and lowers it with debts', () => {
    const { comfortableMonthly, lenderMaxMonthly, lenderMaxWithDebts } = figures.example
    expect(comfortableMonthly).toBeLessThanOrEqual(lenderMaxMonthly)
    expect(lenderMaxWithDebts).toBeLessThan(lenderMaxMonthly)
  })

  it('shows a higher rate shrinking the comfortable price', () => {
    expect(figures.example.comfortablePriceAtHigherRate).toBeLessThan(figures.example.comfortablePrice)
  })

  it('reports the state extremes from the cost tables', () => {
    expect(figures.tax.lowestState).toEqual({ state: 'HI', value: 0.3 })
    expect(figures.tax.highestState).toEqual({ state: 'TX', value: 1.6 })
    expect(figures.insurance.lowest.state).toBe('OH')
    expect(figures.insurance.highest.state).toBe('TX')
  })

  it('prices the Texas example with Texas tax and insurance, not national figures', () => {
    expect(figures.example.local).toEqual({ propertyTaxRate: 1.6, annualInsurance: 4000 })
    const national = computeGuideFigures(records, { ...tables, stateTaxRate: { ...tables.stateTaxRate, TX: 1 }, stateInsurance: { ...tables.stateInsurance, TX: 2000 } })
    expect(figures.example.comfortablePrice).toBeLessThan(national.example.comfortablePrice)
  })

  it('assumes the same down payment as the tool defaults in every example', () => {
    expect(figures.example.downPct).toBe(DEFAULT_AFFORDABILITY.assumedDownPct)
  })

  it('uses medians across ZIPs', () => {
    expect(figures.medianHomeValue).toBe(375_000)
    expect(figures.medianRent).toBe(1650)
    expect(figures.rentVsBuy.zipsCompared).toBe(4)
  })
})
