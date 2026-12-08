import { describe, expect, it } from 'vitest'
import { QUALITY } from '../../shared/dataContract'
import type { HousingDataEntry } from '../../types'
import { getHousingBudget } from '../budget'
import { resolveTaxState } from '../taxState'
import { classifyEntries } from '../tiers'
import {
  ONBOARDING_STORAGE_KEY,
  computeStanding,
  markOnboardingDone,
  shouldShowOnboarding,
  toShares,
} from '../onboarding'
import { makeInputs } from './makeInputs'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    data,
  }
}

function zip(n: number, value: number): HousingDataEntry {
  return {
    zip: String(10000 + n),
    name: `Town ${n}, TX`,
    state: 'TX',
    lat: 30,
    lon: -97,
    medianHomeValue: value,
    medianRent: Math.round(value / 200),
  }
}

const ENTRIES = [100, 150, 200, 250, 300, 350, 400, 450, 500, 600, 800, 1000].map((k, i) => zip(i, k * 1000))

describe('shouldShowOnboarding', () => {
  it('shows on a first visit without parameters', () => {
    expect(shouldShowOnboarding({ search: '' }, memoryStorage())).toBe(true)
    expect(shouldShowOnboarding({ search: '?utm_source=x' }, memoryStorage())).toBe(true)
  })

  it.each(['?inc=90000', '?work=20024&mins=45', '?view=state&state=OH', '?ten=rent'])('hides for the share link %s', (search) => {
    expect(shouldShowOnboarding({ search }, memoryStorage())).toBe(false)
  })

  it('hides once finished or skipped, using only the localStorage flag', () => {
    const storage = memoryStorage()
    markOnboardingDone(storage)
    expect(storage.data.size).toBe(1)
    expect(storage.data.has(ONBOARDING_STORAGE_KEY)).toBe(true)
    expect(shouldShowOnboarding({ search: '' }, storage)).toBe(false)
  })

  it('does not show when storage is missing or throws', () => {
    expect(shouldShowOnboarding({ search: '' }, null)).toBe(false)
    expect(shouldShowOnboarding({ search: '' }, { getItem: () => { throw new Error('denied') } })).toBe(false)
  })

  it('survives a storage that refuses writes', () => {
    expect(() => markOnboardingDone({ setItem: () => { throw new Error('full') } })).not.toThrow()
    expect(() => markOnboardingDone(null)).not.toThrow()
  })
})

describe('toShares', () => {
  it('adds up to exactly 100', () => {
    const shares = toShares({ affordable: 1, stretch: 1, unaffordable: 1 })!
    expect(shares.affordable + shares.stretch + shares.unaffordable).toBe(100)
  })

  it('is null without data', () => {
    expect(toShares({ affordable: 0, stretch: 0, unaffordable: 0 })).toBeNull()
  })
})

describe('computeStanding tax state', () => {
  const dc: HousingDataEntry = { zip: '20024', name: 'Washington, DC', state: 'DC', lat: 38.9, lon: -77, medianHomeValue: 600_000, medianRent: 2500 }
  const entries = [dc, ...ENTRIES]

  it('taxes a skipped state at the work ZIP state, as the map does', () => {
    const skipped = makeInputs({ annualIncome: 165_000, filingStatus: 'head_of_household', residenceState: null })
    const mapState = resolveTaxState({ chosen: null, currentZipState: null, viewedState: null, workZipState: 'DC' })!.state
    const onMap = getHousingBudget({ ...skipped, residenceState: mapState })!
    const standing = computeStanding(skipped, entries, { commuteTimes: { '20024': 0 }, maxMinutes: 45, workZip: '20024' })!
    expect(standing.stateTaxIncluded).toBe(true)
    expect(standing.takeHomeMonthly).toBe(onMap.takeHome.takeHomeMonthly)
  })

  it('leaves the state untaxed when it was skipped and there is no work ZIP', () => {
    const skipped = makeInputs({ residenceState: null })
    expect(computeStanding(skipped, entries)!.stateTaxIncluded).toBe(false)
  })

  it('lets a chosen state win over the work ZIP state', () => {
    const chosen = makeInputs({ annualIncome: 165_000, residenceState: 'TX' })
    const standing = computeStanding(chosen, entries, { commuteTimes: null, maxMinutes: 45, workZip: '20024' })!
    expect(standing.takeHomeMonthly).toBe(getHousingBudget(chosen)!.takeHome.takeHomeMonthly)
  })
})

describe('computeStanding', () => {
  it('is null without an income', () => {
    expect(computeStanding(makeInputs({ annualIncome: null }), ENTRIES)).toBeNull()
  })

  it('counts agree with the tier classifier the map uses', () => {
    const inputs = makeInputs()
    const standing = computeStanding(inputs, ENTRIES)!
    expect(standing.counts).toEqual(classifyEntries(ENTRIES, inputs).counts)
    expect(standing.counts.affordable).toBeGreaterThan(0)
    expect(standing.counts.unaffordable).toBeGreaterThan(0)
  })

  it('says so when a local income tax applies but no current ZIP says which locality', () => {
    expect(computeStanding(makeInputs({ residenceState: 'MD' }), ENTRIES)!.localTaxNote).toMatch(/Maryland county tax/)
    expect(computeStanding(makeInputs({ residenceState: 'TX' }), ENTRIES)!.localTaxNote).toBeNull()
  })

  it('reports prices, take-home and cash needed when buying', () => {
    const standing = computeStanding(makeInputs(), ENTRIES)!
    expect(standing.takeHomeMonthly).toBeGreaterThan(4000)
    expect(standing.comfortable).toBeGreaterThan(100_000)
    expect(standing.lenderMax).toBeGreaterThanOrEqual(standing.comfortable)
    expect(standing.cashNeeded).toBeCloseTo(standing.comfortable * 0.23, -2)
  })

  it('computes cash needed at the comfortable price even when the visitor typed their own cash', () => {
    const typed = computeStanding(makeInputs({ cashForDownPayment: 60_000 }), ENTRIES)!
    expect(typed.cashNeeded).not.toBe(60_000)
    expect(typed.cashNeeded).toBeCloseTo(typed.comfortable * 0.23, -2)
  })

  it('never lists an area whose typical value is above the comfortable price', () => {
    const standing = computeStanding(makeInputs(), ENTRIES)!
    expect(standing.areas.length).toBeGreaterThan(0)
    for (const area of standing.areas) expect(area.value).toBeLessThanOrEqual(standing.comfortable)
  })

  it('reports monthly rent figures and no cash when renting', () => {
    const standing = computeStanding(makeInputs({ tenure: 'rent' }), ENTRIES)!
    expect(standing.cashNeeded).toBeNull()
    expect(standing.comfortable).toBeCloseTo(standing.takeHomeMonthly * 0.3, -1)
  })

  it('limits everything to the ZIPs inside the drive time', () => {
    const times = { [ENTRIES[0].zip]: 10, [ENTRIES[1].zip]: 30, [ENTRIES[2].zip]: 80 }
    const standing = computeStanding(makeInputs(), ENTRIES, { commuteTimes: times, maxMinutes: 45 })!
    expect(standing.counts.total).toBe(2)
    expect(standing.scopedToCommute).toBe(true)
    expect(standing.areasBasis).toBe('commute')
  })

  describe('top areas', () => {
    it('lists at most three distinct affordable areas, most home first, without a commute', () => {
      const inputs = makeInputs()
      const { tierByZip } = classifyEntries(ENTRIES, inputs)
      const standing = computeStanding(inputs, ENTRIES)!
      expect(standing.areas).toHaveLength(3)
      for (const area of standing.areas) expect(tierByZip.get(area.zip)).toBe('affordable')
      const values = standing.areas.map((a) => a.value)
      expect(values).toEqual([...values].sort((a, b) => b - a))
    })

    it('skips ZIPs with unreliable or top-coded figures', () => {
      const inputs = makeInputs()
      const first = computeStanding(inputs, ENTRIES)!.areas[0].zip
      for (const quality of [QUALITY.LOW_VALUE_PRECISION, QUALITY.VALUE_TOP_CODED, QUALITY.TINY_POPULATION, QUALITY.AGE_RESTRICTED]) {
        const flagged = ENTRIES.map((e) => (e.zip === first ? { ...e, quality } : e))
        expect(computeStanding(inputs, flagged)!.areas.map((a) => a.zip)).not.toContain(first)
      }
    })

    it('keeps one ZIP per city', () => {
      const sameCity = ENTRIES.map((e) => ({ ...e, name: 'Austin, TX' }))
      expect(computeStanding(makeInputs(), sameCity)!.areas).toHaveLength(1)
    })

    it('limits the areas to the chosen state when there is no work ZIP', () => {
      const ohio = ENTRIES.slice(0, 6).map((e, i) => ({ ...e, zip: String(44000 + i), name: `Ohio Town ${i}, OH`, state: 'OH' }))
      const standing = computeStanding(makeInputs({ residenceState: 'OH' }), [...ENTRIES, ...ohio])!
      expect(standing.areasState).toBe('OH')
      expect(standing.areas.length).toBeGreaterThan(0)
      for (const area of standing.areas) expect(area.state).toBe('OH')
    })

    it('falls back to the whole country when no state is chosen or the state has no ZIPs', () => {
      expect(computeStanding(makeInputs({ residenceState: null }), ENTRIES)!.areasState).toBeNull()
      const standing = computeStanding(makeInputs({ residenceState: 'OH' }), ENTRIES)!
      expect(standing.areasState).toBeNull()
      expect(standing.areas).toHaveLength(3)
    })

    it('ranks by drive time when there is a commute', () => {
      const times = Object.fromEntries(ENTRIES.map((e, i) => [e.zip, 50 - i * 4]))
      const standing = computeStanding(makeInputs(), ENTRIES, { commuteTimes: times, maxMinutes: 60 })!
      const minutes = standing.areas.map((a) => a.driveMinutes!)
      expect(minutes).toEqual([...minutes].sort((a, b) => a - b))
    })
  })

  describe('what changes it', () => {
    it('computes the extra comfortable ZIPs by re-scoring', () => {
      const inputs = makeInputs()
      const standing = computeStanding(inputs, ENTRIES)!
      const change = standing.whatChanges!
      expect(change.lever).toBe('income')
      const rescored = classifyEntries(ENTRIES, { ...inputs, annualIncome: 75_000 + change.amount }).counts.affordable
      expect(change.extraZips).toBe(rescored - standing.counts.affordable)
      expect(change.text).toContain(`+$${change.amount.toLocaleString('en-US')} in income`)
    })

    it('offers cash when cash is what holds the price down', () => {
      const inputs = makeInputs({ annualIncome: 200_000, cashForDownPayment: 20_000 })
      const change = computeStanding(inputs, ENTRIES)!.whatChanges!
      expect(change.lever).toBe('cash')
      expect(change.text).toMatch(/in cash adds \d+ affordable ZIPs?$/)
    })

    it('never offers cash when renting or when no cash was entered', () => {
      expect(computeStanding(makeInputs({ tenure: 'rent' }), ENTRIES)!.whatChanges?.lever).not.toBe('cash')
      expect(computeStanding(makeInputs(), ENTRIES)!.whatChanges?.lever).not.toBe('cash')
    })

    it('is null when nothing in reach changes the count', () => {
      expect(computeStanding(makeInputs(), [zip(1, 50_000_000), zip(2, 60_000_000)])!.whatChanges).toBeNull()
    })
  })
})
