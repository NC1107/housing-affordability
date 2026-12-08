import { describe, expect, it } from 'vitest'
import { describeDebtImpact, getHousingBudget, lenderMaxMonthlyHousing } from '../budget'
import { getCostBands, tierForCost } from '../costBands'
import { DTI_PRESETS, DEFAULT_AFFORDABILITY, describeDti, dtiPresetOf } from '../defaults'
import { makeInputs } from './makeInputs'

describe('spending cushion bands', () => {
  it('keeps the larger cushion for affordable and the smaller for stretch (OH, $90k, $2,500 spending)', () => {
    const inputs = makeInputs({ annualIncome: 90_000, residenceState: 'OH', includeSpending: true, monthlySpending: 2_500 })
    const bands = getCostBands(inputs)!
    const budget = getHousingBudget(inputs)!
    const takeHome = budget.takeHome.takeHomeMonthly
    expect(bands.affordableMax).toBeLessThanOrEqual(bands.stretchMax)
    expect(bands.affordableMax).toBeCloseTo(Math.min(budget.comfortableMonthly, takeHome - 2_500 - 0.25 * takeHome), 6)
    expect(bands.stretchMax).toBeCloseTo(Math.min(budget.lenderMaxMonthly, takeHome - 2_500 - 0.15 * takeHome), 6)
    expect(bands.stretchMax).toBeGreaterThan(1_761)
  })

  it('keeps the bands ordered across incomes, debts, spending and comfort shares', () => {
    for (const annualIncome of [25_000, 60_000, 90_000, 150_000, 400_000]) {
      for (const monthlySpending of [0, 500, 2_000, 2_500, 4_000, 8_000]) {
        for (const monthlyDebts of [0, 400, 1_500]) {
          for (const comfortPct of [20, 30, 45]) {
            const inputs = makeInputs({ annualIncome, monthlySpending, monthlyDebts, comfortPct, includeSpending: true })
            const bands = getCostBands(inputs)!
            expect(bands.affordableMax, JSON.stringify({ annualIncome, monthlySpending, monthlyDebts, comfortPct })).toBeLessThanOrEqual(bands.stretchMax)
          }
        }
      }
    }
  })

  it('never lets spending raise a band above the comfortable or lender limit', () => {
    const inputs = makeInputs({ annualIncome: 200_000, includeSpending: true, monthlySpending: 300 })
    const budget = getHousingBudget(inputs)!
    const bands = getCostBands(inputs)!
    expect(bands.affordableMax).toBeLessThanOrEqual(budget.comfortableMonthly)
    expect(bands.stretchMax).toBeLessThanOrEqual(budget.lenderMaxMonthly)
  })

  it('leaves a gap-free ladder: affordable, then stretch, then unaffordable', () => {
    const inputs = makeInputs({ annualIncome: 90_000, includeSpending: true, monthlySpending: 2_500 })
    const bands = getCostBands(inputs)!
    expect(tierForCost(bands.affordableMax, bands)).toBe('affordable')
    expect(tierForCost(bands.affordableMax + 0.01, bands)).toBe('stretch')
    expect(tierForCost(bands.stretchMax, bands)).toBe('stretch')
    expect(tierForCost(bands.stretchMax + 0.01, bands)).toBe('unaffordable')
  })
})

describe('lender maximum limits', () => {
  it('defaults to a 43% back-end limit with the front-end limit off', () => {
    expect(DEFAULT_AFFORDABILITY.backDtiPct).toBe(43)
    expect(DEFAULT_AFFORDABILITY.frontDtiPct).toBeNull()
    expect(lenderMaxMonthlyHousing(10_000, DEFAULT_AFFORDABILITY)).toBe(4_300)
  })

  it('subtracts debts from the back-end limit', () => {
    expect(lenderMaxMonthlyHousing(10_000, { ...DEFAULT_AFFORDABILITY, monthlyDebts: 350 })).toBe(3_950)
  })

  it('keeps 28/36 as the conservative preset', () => {
    const conservative = DTI_PRESETS.find((p) => p.id === 'conservative')!
    const inputs = { ...DEFAULT_AFFORDABILITY, frontDtiPct: conservative.frontDtiPct, backDtiPct: conservative.backDtiPct }
    expect(lenderMaxMonthlyHousing(10_000, inputs)).toBeCloseTo(2_800, 6)
    expect(dtiPresetOf(inputs)?.id).toBe('conservative')
    expect(describeDti(inputs)).toBe('28/36 DTI')
    expect(describeDti(DEFAULT_AFFORDABILITY)).toBe('43% DTI')
  })
})

describe('debt impact', () => {
  const base = makeInputs({ annualIncome: 78_000, residenceState: 'OH', frontDtiPct: null, backDtiPct: 43 })

  it('says debts lower the lender maximum under the 43% default', () => {
    const impact = describeDebtImpact({ ...base, monthlyDebts: 350 })!
    expect(impact.changesResult).toBe(true)
    expect(getHousingBudget({ ...base, monthlyDebts: 350 })!.lenderMaxMonthly).toBeLessThan(getHousingBudget(base)!.lenderMaxMonthly)
  })

  it('explains why debts change nothing when the housing-only limit binds', () => {
    const conservative = { ...base, frontDtiPct: 28, backDtiPct: 36, monthlyDebts: 350 }
    const impact = describeDebtImpact(conservative)!
    expect(impact.changesResult).toBe(false)
    expect(impact.reason).toContain('housing-only limit')
    expect(getHousingBudget(conservative)!.lenderMaxMonthly).toBe(getHousingBudget({ ...conservative, monthlyDebts: 0 })!.lenderMaxMonthly)
  })

  it('says so when no debts were entered', () => {
    expect(describeDebtImpact(base)!.reason).toContain('no monthly debts')
  })
})
