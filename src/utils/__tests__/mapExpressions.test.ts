import { describe, expect, it } from 'vitest'
import {
  CHOROPLETH_STEPS,
  affordabilityColor,
  diffFeatureStates,
  tierByZip,
} from '../mapExpressions'
import type { ZipMarker } from '../../types'

const markers: ZipMarker[] = [
  { zip: '80202', lat: 0, lon: 0, tier: 'affordable' },
  { zip: '80203', lat: 0, lon: 0, tier: 'stretch' },
]

describe('tierByZip', () => {
  it('indexes markers by ZIP', () => {
    expect(tierByZip(markers).get('80203')).toBe('stretch')
    expect(tierByZip(markers).size).toBe(2)
  })
})

describe('diffFeatureStates', () => {
  it('writes only changed and new ids and removes dropped ones', () => {
    const prev = new Map([['a', 'x'], ['b', 'y'], ['c', 'z']])
    const next = new Map([['a', 'x'], ['b', 'changed'], ['d', 'new']])
    expect(diffFeatureStates(prev, next)).toEqual({ set: [['b', 'changed'], ['d', 'new']], remove: ['c'] })
  })

  it('is empty when nothing changed', () => {
    const state = new Map([['a', 1]])
    expect(diffFeatureStates(state, new Map(state))).toEqual({ set: [], remove: [] })
  })
})

describe('state choropleth', () => {
  it('buckets percentages to the legend colors', () => {
    expect(affordabilityColor(95)).toBe(CHOROPLETH_STEPS[5].color)
    expect(affordabilityColor(80)).toBe(CHOROPLETH_STEPS[5].color)
    expect(affordabilityColor(45)).toBe(CHOROPLETH_STEPS[3].color)
    expect(affordabilityColor(10)).toBe(CHOROPLETH_STEPS[1].color)
    expect(affordabilityColor(5)).toBe(CHOROPLETH_STEPS[0].color)
  })

  it('uses a distinct color for every step', () => {
    expect(new Set(CHOROPLETH_STEPS.map((s) => s.color)).size).toBe(CHOROPLETH_STEPS.length)
  })
})
