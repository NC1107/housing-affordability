import { describe, expect, it } from 'vitest'
import { summarizeStates } from '../housingData'
import { makeInputs } from './makeInputs'
import type { HousingDataEntry } from '../../types'

function entry(zip: string, state: string, medianHomeValue: number | null, medianRent: number | null): HousingDataEntry {
  return { zip, state, lat: 0, lon: 0, medianHomeValue, medianRent }
}

const entries = [
  entry('80202', 'CO', 150000, 1200),
  entry('80203', 'CO', 900000, 3500),
  entry('27601', 'NC', 200000, null),
]

describe('summarizeStates', () => {
  const inputs = makeInputs({ annualIncome: 100000 })

  it('counts tiers per state for purchases', () => {
    const co = summarizeStates(entries, inputs).find((s) => s.state === 'CO')!
    expect(co.totalZips).toBe(2)
    expect(co.affordableCount).toBe(1)
    expect(co.unaffordableCount).toBe(1)
    expect(co.pctAffordable).toBe(50)
  })

  it('uses rent values and skips ZIPs without rent when renting', () => {
    const rentStates = summarizeStates(entries, { ...inputs, tenure: 'rent' })
    expect(rentStates.find((s) => s.state === 'NC')).toBeUndefined()
    const co = rentStates.find((s) => s.state === 'CO')!
    expect(co.affordableCount).toBe(1)
    expect(co.unaffordableCount).toBe(1)
  })

  it('sorts by share affordable, highest first', () => {
    const sorted = summarizeStates(entries, inputs)
    expect(sorted[0].state).toBe('NC')
  })

  it('omits states whose ZIPs have no value for the tenure instead of dividing by zero', () => {
    const unknown = [entry('99501', 'AK', null, null), entry('99502', 'AK', null, null), ...entries]
    for (const tenure of ['buy', 'rent'] as const) {
      const states = summarizeStates(unknown, { ...inputs, tenure })
      expect(states.find((s) => s.state === 'AK')).toBeUndefined()
      for (const s of states) {
        expect(Number.isNaN(s.pctAffordable)).toBe(false)
        expect(s.totalZips).toBe(s.affordableCount + s.stretchCount + s.unaffordableCount)
      }
    }
  })

  it('returns no states for an empty list', () => {
    expect(summarizeStates([], inputs)).toEqual([])
  })
})
