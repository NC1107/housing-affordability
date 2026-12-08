import { describe, expect, it } from 'vitest'
import { classifyEntries, createTierClassifier, groupByState, selectScopeCounts, summarizeStates } from '../tiers'
import { QUALITY } from '../../shared/dataContract'
import { getEntryTier } from '../mortgage'
import { makeInputs } from './makeInputs'
import type { AffordabilityInputs, HousingDataEntry } from '../../types'

function entry(zip: string, state: string, medianHomeValue: number | null, medianRent: number | null): HousingDataEntry {
  return { zip, state, lat: 0, lon: 0, medianHomeValue, medianRent }
}

const entries = [
  entry('80202', 'CO', 150000, 1200),
  entry('80203', 'CO', 900000, 3500),
  entry('27601', 'NC', 200000, null),
]

function summarize(list: HousingDataEntry[], inputs: AffordabilityInputs) {
  return summarizeStates(groupByState(list), classifyEntries(list, inputs).tierByZip)
}

describe('summarizeStates', () => {
  const inputs = makeInputs({ annualIncome: 100000 })

  it('counts tiers per state for purchases', () => {
    const co = summarize(entries, inputs).find((s) => s.state === 'CO')!
    expect(co.totalZips).toBe(2)
    expect(co.affordableCount).toBe(1)
    expect(co.unaffordableCount).toBe(1)
    expect(co.pctAffordable).toBe(50)
  })

  it('uses rent values and skips ZIPs without rent when renting', () => {
    const rentStates = summarize(entries, { ...inputs, tenure: 'rent' })
    expect(rentStates.find((s) => s.state === 'NC')).toBeUndefined()
    const co = rentStates.find((s) => s.state === 'CO')!
    expect(co.affordableCount).toBe(1)
    expect(co.unaffordableCount).toBe(1)
  })

  it('sorts by share affordable, highest first', () => {
    expect(summarize(entries, inputs)[0].state).toBe('NC')
  })

  it('omits states whose ZIPs have no value for the tenure instead of dividing by zero', () => {
    const unknown = [entry('99501', 'AK', null, null), entry('99502', 'AK', null, null), ...entries]
    for (const tenure of ['buy', 'rent'] as const) {
      const states = summarize(unknown, { ...inputs, tenure })
      expect(states.find((s) => s.state === 'AK')).toBeUndefined()
      for (const s of states) {
        expect(Number.isNaN(s.pctAffordable)).toBe(false)
        expect(s.totalZips).toBe(s.affordableCount + s.stretchCount + s.unaffordableCount)
      }
    }
  })

  it('returns no states for an empty list', () => {
    expect(summarize([], inputs)).toEqual([])
  })
})

describe('classifyEntries', () => {
  it('counts add up: withData is the sum of the three tiers and total includes ZIPs without a value', () => {
    const { counts } = classifyEntries([...entries, entry('99999', 'AK', null, null)], makeInputs({ annualIncome: 100000 }))
    expect(counts.total).toBe(4)
    expect(counts.withData).toBe(3)
    expect(counts.affordable + counts.stretch + counts.unaffordable + counts.thin).toBe(counts.withData)
  })

  it('keeps low-confidence ZIPs out of the tier counts and reports them as thin data', () => {
    const thin = { ...entry('20006', 'DC', 150000, 1200), quality: QUALITY.LOW_VALUE_PRECISION }
    const { counts, tierByZip } = classifyEntries([...entries, thin], makeInputs({ annualIncome: 100000 }))
    expect(tierByZip.get('20006')).toBe('affordable')
    expect(counts.withData).toBe(4)
    expect(counts.thin).toBe(1)
    expect(counts.thinFit).toBe(1)
    expect(counts.affordable).toBe(2)
    expect(counts.affordable + counts.stretch + counts.unaffordable + counts.thin).toBe(counts.withData)
  })

  it('judges reliability on the figure of the chosen tenure only', () => {
    const thinValue = { ...entry('20006', 'DC', 150000, 1200), quality: QUALITY.LOW_VALUE_PRECISION }
    const buy = classifyEntries([thinValue], makeInputs({ annualIncome: 100000 })).counts
    const rent = classifyEntries([thinValue], makeInputs({ annualIncome: 100000, tenure: 'rent' })).counts
    expect(buy.thin).toBe(1)
    expect(rent.thin).toBe(0)
    expect(rent.affordable).toBe(1)
  })

  it('has no tiers without an income', () => {
    const { counts, tierByZip } = classifyEntries(entries, makeInputs({ annualIncome: null }))
    expect(counts.withData).toBe(0)
    expect(tierByZip.get('80202')).toBe('unknown')
  })
})

describe('createTierClassifier matches the per-ZIP amortization', () => {
  const incomes = [25_000, 47_000, 85_000, 150_000, 400_000]
  const variants: Array<Partial<AffordabilityInputs>> = [
    {},
    { tenure: 'rent' },
    { assumedDownPct: 5 },
    { assumedDownPct: 50, interestRate: 0 },
    { loanTermYears: 15, hoaMonthly: 300, annualInsurance: 4000 },
    { monthlyDebts: 800, comfortPct: 40 },
    { includeSpending: true, monthlySpending: 2500 },
    { includeSpending: true, monthlySpending: 5000, tenure: 'rent' },
    { includeSpending: true, monthlySpending: 1200, assumedDownPct: 10, monthlyDebts: 300 },
  ]

  it('agrees on a dense value sweep', () => {
    for (const income of incomes) {
      for (const variant of variants) {
        const inputs = makeInputs({ annualIncome: income, ...variant })
        const classify = createTierClassifier(inputs)
        for (let value = 1000; value <= 3_000_000; value += value < 20_000 ? 997 : 14_999) {
          const sample = { medianHomeValue: value, medianRent: Math.round(value / 150) }
          expect(classify(sample), `income ${income} ${JSON.stringify(variant)} value ${value}`).toBe(getEntryTier(sample, inputs))
        }
      }
    }
  })

  it('returns unknown for missing values and for no income', () => {
    expect(createTierClassifier(makeInputs())({ medianHomeValue: null, medianRent: 1000 })).toBe('unknown')
    expect(createTierClassifier(makeInputs({ tenure: 'rent' }))({ medianHomeValue: 1, medianRent: null })).toBe('unknown')
    expect(createTierClassifier(makeInputs({ annualIncome: null }))({ medianHomeValue: 1, medianRent: 1 })).toBe('unknown')
  })
})

describe('selectScopeCounts', () => {
  it('gives one count for the area that the drive-time label, summary and table share', () => {
    const inputs = makeInputs({ annualIncome: 100000, tenure: 'rent' })
    const tiers = classifyEntries(entries, inputs)
    const counts = selectScopeCounts(entries, tiers, entries)
    expect(counts.inArea).toBe(3)
    expect(counts.withData).toBe(2)
    expect(counts.inArea).toBe(tiers.counts.total)
    expect(counts.listed).toBe(3)
  })

  it('reports fewer listed ZIPs when over-budget ZIPs are hidden, without changing the area count', () => {
    const inputs = makeInputs({ annualIncome: 100000 })
    const tiers = classifyEntries(entries, inputs)
    const shown = entries.filter((e) => tiers.tierByZip.get(e.zip) !== 'unaffordable')
    const counts = selectScopeCounts(entries, tiers, shown)
    expect(counts.inArea).toBe(3)
    expect(counts.listed).toBe(shown.length)
    expect(counts.listed).toBeLessThan(counts.inArea)
  })
})
