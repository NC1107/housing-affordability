import { describe, it, expect } from 'vitest'
import { formatAttribution } from './attribution'

describe('formatAttribution', () => {
  it('names the ACS window and HPI year', () => {
    expect(formatAttribution({ acsVintage: 2024, hpiYear: 2025 })).toBe(
      'Source: U.S. Census Bureau ACS 5-year 2020-2024; FHFA HPI 2025',
    )
  })

  it('omits a source whose vintage is unknown', () => {
    expect(formatAttribution({ acsVintage: 2024, hpiYear: null })).toBe(
      'Source: U.S. Census Bureau ACS 5-year 2020-2024',
    )
  })
})
