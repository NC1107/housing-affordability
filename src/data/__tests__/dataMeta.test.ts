import { describe, expect, it } from 'vitest'
import { formatMetaDate } from '../dataMeta'

describe('formatMetaDate', () => {
  it('shows the stored calendar day without a timezone shift', () => {
    expect(formatMetaDate('2026-12-08')).toBe('December 8, 2026')
    expect(formatMetaDate('2026-01-01')).toBe('January 1, 2026')
    expect(formatMetaDate('2026-12-31')).toBe('December 31, 2026')
  })

  it('returns null for missing or malformed dates', () => {
    expect(formatMetaDate(null)).toBeNull()
    expect(formatMetaDate('not a date')).toBeNull()
  })
})
