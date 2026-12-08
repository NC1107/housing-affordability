import { describe, expect, it } from 'vitest'
import { describeVerdict } from '../verdict'

const base = { hasIncome: true, loading: false, tenure: 'buy' as const, withData: 428, affordable: 30, stretch: 16, scope: 'in Maryland' }

describe('describeVerdict', () => {
  it('asks for an income instead of assuming one', () => {
    expect(describeVerdict({ ...base, hasIncome: false }).short).toMatch(/Enter your income/)
  })
  it('counts affordable plus stretch ZIPs against ZIPs with data', () => {
    const verdict = describeVerdict(base)
    expect(verdict.short).toBe('46 of 428 ZIPs with home value data in Maryland fit your budget')
    expect(verdict.fit).toBe(46)
  })
  it('names low-confidence ZIPs next to the count and never adds them to it', () => {
    const verdict = describeVerdict({ ...base, thinFit: 2 })
    expect(verdict.headline).toBe('46 of 428 ZIPs with home value data in Maryland fit your budget, plus 2 with thin data')
    expect(verdict.compact).toBe('46 of 428 ZIPs in Maryland fit, plus 2 with thin data')
    expect(verdict.fit).toBe(46)
  })
  it('says so when the area has no data', () => {
    expect(describeVerdict({ ...base, withData: 0 }).short).toMatch(/No ZIPs with home value data/)
  })
})
