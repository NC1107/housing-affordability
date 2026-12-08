import { describe, expect, it } from 'vitest'
import { formatMetaDate } from '../../data/attribution'
import { formatBounded } from '../format'

describe('formatBounded', () => {
  it('adds a plus to top-coded figures only', () => {
    expect(formatBounded(3500, true)).toBe('$3,500+')
    expect(formatBounded(2_000_000, true)).toBe('$2,000,000+')
    expect(formatBounded(3400, false)).toBe('$3,400')
    expect(formatBounded(null, true, '-')).toBe('-')
  })
})

describe('formatMetaDate', () => {
  it('shows a timestamp in the requested time zone so a US evening is not tomorrow', () => {
    const stamp = '2026-12-08T03:41:00.000Z'
    expect(formatMetaDate(stamp, 'UTC')).toBe('December 8, 2026')
    expect(formatMetaDate(stamp, 'America/Los_Angeles')).toBe('December 7, 2026')
  })

  it('keeps a bare date as that date everywhere', () => {
    expect(formatMetaDate('2026-12-08', 'America/Los_Angeles')).toBe('December 8, 2026')
  })

  it('returns null for missing or invalid input', () => {
    expect(formatMetaDate(null)).toBeNull()
    expect(formatMetaDate('soon')).toBeNull()
  })
})
