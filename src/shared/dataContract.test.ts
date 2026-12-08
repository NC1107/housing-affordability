import { describe, expect, it } from 'vitest'
import { AGE_RESTRICTED_ZIPS } from './ageRestricted'
import { isAgeRestrictedZip, isOlderPopulationZip, isReliable, isTaxRateLowerBound, isTopCoded, QUALITY } from './dataContract'

describe('data quality bits', () => {
  it('treats ZIPs with no flags as reliable for both kinds', () => {
    expect(isReliable(undefined, 'value')).toBe(true)
    expect(isReliable(0, 'rent')).toBe(true)
  })

  it('makes only the matching precision bit disqualify a kind, but tiny population disqualifies both', () => {
    expect(isReliable(QUALITY.LOW_VALUE_PRECISION, 'value')).toBe(false)
    expect(isReliable(QUALITY.LOW_VALUE_PRECISION, 'rent')).toBe(true)
    expect(isReliable(QUALITY.LOW_RENT_PRECISION, 'rent')).toBe(false)
    expect(isReliable(QUALITY.TINY_POPULATION, 'value')).toBe(false)
    expect(isReliable(QUALITY.TINY_POPULATION, 'rent')).toBe(false)
  })

  it('does not treat a top-coded figure as unreliable, only as bounded', () => {
    expect(isReliable(QUALITY.VALUE_TOP_CODED, 'value')).toBe(true)
    expect(isTopCoded(QUALITY.VALUE_TOP_CODED, 'value')).toBe(true)
    expect(isTopCoded(QUALITY.VALUE_TOP_CODED, 'rent')).toBe(false)
  })

  it('keeps an older median age apart from a curated age-restricted community', () => {
    expect(isOlderPopulationZip(QUALITY.OLDER_POPULATION)).toBe(true)
    expect(isAgeRestrictedZip(QUALITY.OLDER_POPULATION)).toBe(false)
    expect(isAgeRestrictedZip(QUALITY.AGE_RESTRICTED | QUALITY.TAX_RATE_ESTIMATED)).toBe(true)
    expect(isOlderPopulationZip(undefined)).toBe(false)
    expect(isReliable(QUALITY.OLDER_POPULATION, 'value')).toBe(true)
  })

  it('reads the tax lower-bound flag without affecting reliability', () => {
    expect(isTaxRateLowerBound(QUALITY.TAX_RATE_LOWER_BOUND | QUALITY.VALUE_TOP_CODED)).toBe(true)
    expect(isTaxRateLowerBound(undefined)).toBe(false)
    expect(isReliable(QUALITY.TAX_RATE_LOWER_BOUND, 'value')).toBe(true)
  })
})

describe('curated age-restricted ZIPs', () => {
  it('lists Sun City, Holiday City and Crestwood Village, each with a source', () => {
    for (const zip of ['85373', '85351', '85375', '08757', '08759', '32162', '92637']) expect(AGE_RESTRICTED_ZIPS[zip]?.source, zip).toMatch(/^https:\/\//)
    expect(AGE_RESTRICTED_ZIPS['41845']).toBeUndefined()
  })
})
