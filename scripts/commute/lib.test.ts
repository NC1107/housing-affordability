import { describe, expect, it } from 'vitest'
import { candidateHomes, chunk, haversineKm, parseMatrixTimes, shardKey } from './lib'

const manhattan = { zip: '10001', lat: 40.7506, lon: -73.9972 }
const brooklyn = { zip: '11201', lat: 40.6943, lon: -73.9903 }
const philly = { zip: '19103', lat: 39.9525, lon: -75.1741 }

describe('commute precompute helpers', () => {
  it('shards by 3-digit prefix', () => {
    expect(shardKey('02139')).toBe('021')
  })

  it('measures great-circle distance', () => {
    expect(haversineKm(manhattan, brooklyn)).toBeCloseTo(6.3, 0)
    expect(haversineKm(manhattan, philly)).toBeGreaterThan(125)
    expect(haversineKm(manhattan, philly)).toBeLessThan(135)
  })

  it('keeps only other ZIPs inside the radius', () => {
    const homes = candidateHomes(manhattan, [manhattan, brooklyn, philly], 110)
    expect(homes.map((h) => h.zip)).toEqual(['11201'])
  })

  it('chunks without dropping items', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(chunk([], 3)).toEqual([])
  })

  it('parses the verbose matrix shape with unreachable cells', () => {
    const response = { sources_to_targets: [[{ time: 600 }], [{ time: null }]] }
    expect(parseMatrixTimes(response, 2)).toEqual([600, null])
  })

  it('parses the concise matrix shape', () => {
    const response = { sources_to_targets: { durations: [[120], [null]] } }
    expect(parseMatrixTimes(response, 2)).toEqual([120, null])
  })

  it('rejects an unknown response', () => {
    expect(() => parseMatrixTimes({}, 1)).toThrow('Unrecognized')
  })
})

describe('commute precompute helper edge cases', () => {
  it('rejects chunk sizes that would never advance', () => {
    expect(() => chunk([1, 2], 0)).toThrow(RangeError)
    expect(() => chunk([1, 2], -1)).toThrow(RangeError)
    expect(() => chunk([1, 2], 1.5)).toThrow(RangeError)
  })

  it('keeps a zero-second time as reachable in both shapes', () => {
    expect(parseMatrixTimes({ sources_to_targets: [[{ time: 0 }]] }, 1)).toEqual([0])
    expect(parseMatrixTimes({ sources_to_targets: { durations: [[0]] } }, 1)).toEqual([0])
  })

  it('pads missing rows with null when the matrix is shorter than the source count', () => {
    expect(parseMatrixTimes({ sources_to_targets: [[{ time: 60 }]] }, 3)).toEqual([60, null, null])
    expect(parseMatrixTimes({ sources_to_targets: { durations: [[60]] } }, 2)).toEqual([60, null])
  })

  it('ignores extra matrix rows beyond the source count', () => {
    expect(parseMatrixTimes({ sources_to_targets: [[{ time: 60 }], [{ time: 120 }]] }, 1)).toEqual([60])
  })
})
