import { describe, expect, it } from 'vitest'
import { readDataMeta } from '../../data/dataMeta'
import { AVERAGE_HOUSEHOLD, AVERAGE_HOUSEHOLD_INPUTS } from '../averageHousehold'
import { getHousingBudget } from '../budget'
import { DEFAULT_AFFORDABILITY } from '../defaults'

describe('average American household', () => {
  it('is cited to the same ACS vintage as the shipped housing data, so a data refresh flags a stale figure', () => {
    expect(AVERAGE_HOUSEHOLD.acsVintage).toBe(readDataMeta().acsVintage)
    expect(AVERAGE_HOUSEHOLD.sourceLabel).toContain(`${AVERAGE_HOUSEHOLD.acsVintage - 4}-${AVERAGE_HOUSEHOLD.acsVintage}`)
  })

  it('is a plausible national median household income', () => {
    expect(AVERAGE_HOUSEHOLD.medianIncome).toBeGreaterThan(50_000)
    expect(AVERAGE_HOUSEHOLD.medianIncome).toBeLessThan(120_000)
  })

  it('gives enough to compute a take-home figure without a state', () => {
    const budget = getHousingBudget({ ...DEFAULT_AFFORDABILITY, ...AVERAGE_HOUSEHOLD_INPUTS })
    expect(budget).not.toBeNull()
    expect(budget?.stateTaxIncluded).toBe(false)
  })
})
