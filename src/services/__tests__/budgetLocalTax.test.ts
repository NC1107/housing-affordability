import { describe, expect, it } from 'vitest'
import { getHousingBudget } from '../budget'
import { makeInputs } from './makeInputs'

describe('budget with a local income tax', () => {
  it('subtracts Baltimore City tax from take-home and the comfortable budget: $95,000 single', () => {
    const plain = getHousingBudget(makeInputs({ annualIncome: 95_000, residenceState: 'MD', frontDtiPct: null, backDtiPct: 43 }))!
    const baltimore = getHousingBudget(makeInputs({ annualIncome: 95_000, residenceState: 'MD', residenceLocalTax: '24510', frontDtiPct: null, backDtiPct: 43 }))!
    expect(baltimore.takeHome.local).toBe(2_830)
    expect(plain.takeHome.takeHomeMonthly - baltimore.takeHome.takeHomeMonthly).toBeCloseTo(2_830 / 12, 1)
    expect(plain.comfortableMonthly - baltimore.comfortableMonthly).toBeCloseTo((2_830 / 12) * 0.3, 1)
    expect(baltimore.localTaxNote).toMatch(/Baltimore City.*is in your take-home/)
  })

  it('keeps the state note when no home ZIP says which locality applies', () => {
    const budget = getHousingBudget(makeInputs({ annualIncome: 95_000, residenceState: 'MD' }))!
    expect(budget.takeHome.local).toBe(0)
    expect(budget.localTaxNote).toBe('Not included: Maryland county tax (2.25% to 3.3%). Add My current ZIP to include it.')
  })

  it('keeps every state note to one short sentence or two', () => {
    for (const state of ['MD', 'NY', 'MI', 'PA', 'OH', 'MO'] as const) {
      const note = getHousingBudget(makeInputs({ annualIncome: 95_000, residenceState: state }))!.localTaxNote!
      expect(note.startsWith('Not included: ')).toBe(true)
      expect(note.length).toBeLessThanOrEqual(110)
    }
  })

  it('names a flagged city tax without subtracting it', () => {
    const budget = getHousingBudget(makeInputs({ annualIncome: 80_000, residenceState: 'MI', residenceLocalTax: '2634000' }))!
    expect(budget.takeHome.local).toBe(0)
    expect(budget.localTaxNote).toMatch(/Grand Rapids.*not in your take-home/)
  })

  it('has no note where the state taxes nothing locally', () => {
    expect(getHousingBudget(makeInputs({ annualIncome: 80_000, residenceState: 'TX' }))!.localTaxNote).toBeNull()
  })

  it('ignores the locality when no state is taxed', () => {
    const budget = getHousingBudget(makeInputs({ annualIncome: 80_000, residenceState: null, residenceLocalTax: '24510' }))!
    expect(budget.takeHome.local).toBe(0)
  })
})
