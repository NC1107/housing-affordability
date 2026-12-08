import { describe, expect, it } from 'vitest'
import {
  NO_DATA_FILL,
  TIER_FILL,
  affordabilityColor,
  groupZipsByTier,
  stateFillExpression,
  zipMembership,
  zipTierMatch,
} from '../mapExpressions'
import type { StateAffordability, ZipMarker } from '../../types'

const markers: ZipMarker[] = [
  { zip: '80202', lat: 0, lon: 0, tier: 'affordable' },
  { zip: '80203', lat: 0, lon: 0, tier: 'stretch' },
  { zip: '80204', lat: 0, lon: 0, tier: 'affordable' },
]

describe('zip expressions', () => {
  it('groups ZIPs by tier', () => {
    expect(groupZipsByTier(markers)).toEqual({ affordable: ['80202', '80204'], stretch: ['80203'], unaffordable: [] })
  })

  it('builds a match with one branch per non-empty tier', () => {
    expect(zipTierMatch(groupZipsByTier(markers), TIER_FILL, NO_DATA_FILL)).toEqual([
      'match', ['get', 'zip'], ['80202', '80204'], TIER_FILL.affordable, ['80203'], TIER_FILL.stretch, NO_DATA_FILL,
    ])
  })

  it('falls back to the plain value when there are no ZIPs', () => {
    expect(zipTierMatch(groupZipsByTier([]), TIER_FILL, NO_DATA_FILL)).toBe(NO_DATA_FILL)
  })

  it('builds membership filters and handles the empty set', () => {
    expect(zipMembership(['80202'], true)).toEqual(['match', ['get', 'zip'], ['80202'], true, false])
    expect(zipMembership([], true)).toBe(false)
    expect(zipMembership([], false)).toBe(true)
  })
})

describe('state choropleth', () => {
  const state = (code: string, pct: number): StateAffordability => ({
    state: code, stateName: code, totalZips: 10, affordableCount: 0, stretchCount: 0,
    unaffordableCount: 0, pctAffordable: pct, medianHomeValue: null, medianRent: null,
  })

  it('buckets percentages to the legend colors', () => {
    expect(affordabilityColor(95)).toBe('#15803d')
    expect(affordabilityColor(45)).toBe('#86efac')
    expect(affordabilityColor(5)).toBe('#dc2626')
  })

  it('groups states sharing a color into one branch', () => {
    expect(stateFillExpression([state('CO', 85), state('WA', 90), state('NY', 5)])).toEqual([
      'match', ['get', 'STUSPS'], ['CO', 'WA'], '#15803d', ['NY'], '#dc2626', '#e5e7eb',
    ])
  })
})
