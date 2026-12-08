import { describe, expect, it } from 'vitest'
import type { HousingDataEntry } from '../../types'
import { getHousingBudget } from '../budget'
import { calculateFullMonthlyPayment } from '../mortgage'
import { buildZipRows, matchesZipFilter, toCsv } from '../zipRows'
import { makeInputs } from './makeInputs'

const entry = (over: Partial<HousingDataEntry>): HousingDataEntry => ({
  zip: '80202', name: 'Denver', state: 'CO', lat: 39.7, lon: -105, medianHomeValue: 500000, medianRent: 2000,
  medianHouseholdIncome: 90000, appreciation5yr: 20, hpiLevel: 'zip5', ...over,
})

describe('buildZipRows', () => {
  const inputs = makeInputs({ annualIncome: 100000 })

  it('derives payment, price-to-income and rent share from the visitor inputs', () => {
    const [row] = buildZipRows([entry({})], new Map([['80202', 'stretch']]), inputs, { '80202': 12 })
    expect(row.monthlyPayment).toBeCloseTo(calculateFullMonthlyPayment(500000, inputs).total, 6)
    expect(row.priceToIncome).toBe(5)
    expect(row.rentPctTakeHome).toBeCloseTo((2000 / getHousingBudget(inputs)!.takeHome.takeHomeMonthly) * 100, 6)
    expect(row.tier).toBe('stretch')
    expect(row.driveMinutes).toBe(12)
  })

  it('hides appreciation where the price trend is not local', () => {
    const rows = buildZipRows(
      [entry({ hpiLevel: 'cbsa' }), entry({ zip: '2', hpiLevel: 'state' }), entry({ zip: '3', hpiLevel: undefined })],
      new Map(),
      inputs,
      null,
    )
    expect(rows.map((r) => r.appreciation5yr)).toEqual([null, null, null])
    expect(buildZipRows([entry({ hpiLevel: 'county' })], new Map(), inputs, null)[0].appreciation5yr).toBe(20)
  })

  it('leaves ratios empty without income or values', () => {
    const [row] = buildZipRows([entry({ medianHomeValue: null, medianRent: null })], new Map(), makeInputs({ annualIncome: null }), null)
    expect(row).toMatchObject({ monthlyPayment: null, priceToIncome: null, rentPctTakeHome: null, tier: 'unknown', driveMinutes: null })
  })
})

describe('matchesZipFilter', () => {
  const row = { zip: '80202', city: 'Denver', state: 'CO' }
  it('matches a ZIP prefix, part of a city or a state code', () => {
    expect(matchesZipFilter(row, '802')).toBe(true)
    expect(matchesZipFilter(row, 'denv')).toBe(true)
    expect(matchesZipFilter(row, 'co')).toBe(true)
    expect(matchesZipFilter(row, '20')).toBe(false)
    expect(matchesZipFilter(row, '')).toBe(true)
  })
})

describe('toCsv', () => {
  it('quotes cells and defuses spreadsheet formulas', () => {
    expect(toCsv(['a', 'b'], [['x,y', 1], ['=SUM(A1)', null]])).toBe('a,b\r\n"x,y",1\r\n\'=SUM(A1),\r\n')
  })
})
