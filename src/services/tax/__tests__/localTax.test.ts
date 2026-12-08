import { describe, expect, it } from 'vitest'
import { describeLocalIncomeTax, describeLocalIncomeTaxNote, estimateLocalIncomeTax, hasLocalIncomeTax, LOCAL_INCOME_TAX_COUNTIES } from '../localTax'

describe('local income tax', () => {
  it('knows the counties that levy one: every Maryland county and the five New York City counties', () => {
    for (const fips of ['24031', '24033', '24510', '24005', '36061', '36047', '36005', '36081', '36085']) expect(hasLocalIncomeTax(fips), fips).toBe(true)
    expect(hasLocalIncomeTax('36119')).toBe(false)
    expect(hasLocalIncomeTax('48201')).toBe(false)
    expect(Object.keys(LOCAL_INCOME_TAX_COUNTIES).filter((fips) => fips.startsWith('24'))).toHaveLength(24)
  })

  it('charges Montgomery County 3.20 percent of Maryland taxable income: $165,000 head of household', () => {
    const taxable = 165_000 - 3_350 - 3_200
    const tax = estimateLocalIncomeTax('24031', 165_000, 'head_of_household')
    expect(tax).not.toBeNull()
    expect(tax!.annual).toBe(Math.round(taxable * 0.032))
    expect(tax!.approximate).toBe(false)
  })

  it('charges New York City residents the 2025 rate schedule on New York taxable income', () => {
    // The published schedule rounds its base amounts to dollars, so allow a dollar or two.
    // Single, $100,000 wages: taxable 92,000, tax 1,813 + 3.876% of the excess over 50,000
    const tax = estimateLocalIncomeTax('36061', 100_000, 'single')
    expect(Math.abs(tax!.annual - (1_813 + (92_000 - 50_000) * 0.03876))).toBeLessThanOrEqual(2)
    // Married filing jointly, $200,000 wages: taxable 183,950, tax 3,264 + 3.876% of the excess over 90,000
    expect(Math.abs(estimateLocalIncomeTax('36047', 200_000, 'married_joint')!.annual - (3_264 + (183_950 - 90_000) * 0.03876))).toBeLessThanOrEqual(2)
    // Head of household shares the schedule's own thresholds
    expect(estimateLocalIncomeTax('36081', 20_000, 'head_of_household')!.annual).toBeGreaterThan(0)
  })

  it('marks Anne Arundel and Frederick, which tax by bracket, as an approximation', () => {
    const tax = estimateLocalIncomeTax('24003', 100_000, 'single')
    expect(tax!.approximate).toBe(true)
    expect(tax!.annual).toBeGreaterThan(2_000)
  })

  it('returns nothing where there is no local income tax', () => {
    expect(estimateLocalIncomeTax('48201', 100_000, 'single')).toBeNull()
    expect(describeLocalIncomeTax('48201', 100_000, 'single')).toBeNull()
  })

  it('explains in one sentence what the take-home leaves out', () => {
    const note = describeLocalIncomeTax('24031', 165_000, 'head_of_household')!
    expect(note).toContain('Montgomery County')
    expect(note).toContain('3.2%')
    expect(note).toMatch(/not in your take-home/)
    expect(describeLocalIncomeTax('36061', 100_000, 'single')).toContain('New York City')
  })

  it('gives a state-level note for a flagged ZIP when the county is not known', () => {
    expect(describeLocalIncomeTaxNote('MD')).toContain('2.25% to 3.3%')
    expect(describeLocalIncomeTaxNote('NY')).toContain('New York City')
    expect(describeLocalIncomeTaxNote('TX')).toBeNull()
  })
})
