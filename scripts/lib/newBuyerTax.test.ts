import { describe, expect, it } from 'vitest'
import { NEW_BUYER_COUNTY_RULES, NEW_BUYER_PLACE_RULES, NEW_BUYER_STATE_RULES, newBuyerRate } from './newBuyerTax'

describe('new buyer rules against their cited reports', () => {
  it("prices Harper Woods at its own school district's row of the 2024 Michigan levy report, 72.0802 mills", () => {
    const rule = NEW_BUYER_PLACE_RULES['2636700']
    expect(rule.mills).toBe(72.0802)
    expect(newBuyerRate(rule, undefined)).toBe(3.6)
  })

  it('uses the median of the 38 Miami-Dade millage codes, 19.28 mills, and says so', () => {
    const rule = NEW_BUYER_COUNTY_RULES['12086']
    expect(rule.mills).toBe(19.28)
    expect(rule.note).toContain('median of 19.28 mills across the 38 millage codes')
    expect(rule.note).not.toContain('39')
  })

  it('prices a District of Columbia buyer at 0.85 per $100 less the homestead deduction', () => {
    const rule = NEW_BUYER_STATE_RULES.DC
    expect(rule.mills).toBe(8.5)
    expect(rule.exemption).toBe(95_100)
    expect(newBuyerRate(rule, 698_200)).toBeCloseTo(0.73, 2)
    expect(rule.source).toContain('https://otr.cfo.dc.gov/')
  })
})
