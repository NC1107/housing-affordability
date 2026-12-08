import { describe, expect, it } from 'vitest'
import {
  describeLocalIncomeTax,
  describeLocalIncomeTaxNote,
  estimateLocalIncomeTax,
  hasLocalIncomeTax,
  LOCAL_INCOME_TAX_RULES,
  resolveLocalTaxId,
} from '../localTax'
import { estimateTakeHome } from '../takeHome'

describe('local income tax rules', () => {
  it('knows the counties that levy one: every Maryland county and the five New York City counties', () => {
    for (const id of ['24031', '24033', '24510', '24005', '36061', '36047', '36005', '36081', '36085']) expect(hasLocalIncomeTax(id), id).toBe(true)
    expect(hasLocalIncomeTax('36119')).toBe(false)
    expect(hasLocalIncomeTax('48201')).toBe(false)
    expect(Object.keys(LOCAL_INCOME_TAX_RULES).filter((id) => id.startsWith('24') && id.length === 5)).toHaveLength(24)
  })

  it('models Detroit, Philadelphia, Maryland and New York City, and only flags the other cities', () => {
    for (const id of ['2622000', '42101', '24031', '36047']) expect(LOCAL_INCOME_TAX_RULES[id].modeled, id).toBe(true)
    for (const id of ['2634000', '2938000', '29510', '39']) expect(LOCAL_INCOME_TAX_RULES[id].modeled, id).toBe(false)
  })

  it('lists all 24 Michigan cities with an income tax', () => {
    expect(Object.values(LOCAL_INCOME_TAX_RULES).filter((rule) => rule.state === 'MI')).toHaveLength(24)
  })

  it('every rule cites a primary source URL', () => {
    for (const [id, rule] of Object.entries(LOCAL_INCOME_TAX_RULES)) expect(rule.source, id).toMatch(/https:\/\//)
  })
})

describe('resolving a ZIP to its local tax', () => {
  it('prefers the place over the county over the state', () => {
    expect(resolveLocalTaxId({ countyFips: '26163', placeFips: '2622000' })).toBe('2622000')
    expect(resolveLocalTaxId({ countyFips: '24031', placeFips: '2476650' })).toBe('24031')
    expect(resolveLocalTaxId({ countyFips: '39049', placeFips: '3918000' })).toBe('39')
    expect(resolveLocalTaxId({ countyFips: '26163', placeFips: '2686000' })).toBeNull()
    expect(resolveLocalTaxId({ countyFips: '48201' })).toBeNull()
  })
})

describe('estimating the local tax', () => {
  it('charges Montgomery County 3.20 percent of Maryland taxable income: $165,000 head of household', () => {
    const taxable = 165_000 - 6_700 - 1_600
    const tax = estimateLocalIncomeTax('24031', 165_000, 165_000, 'head_of_household')
    expect(tax!.annual).toBe(Math.round(taxable * 0.032))
    expect(tax!.approximate).toBe(false)
  })

  it('charges Baltimore City 3.20 percent: $95,000 single is $2,830', () => {
    expect(estimateLocalIncomeTax('24510', 95_000, 95_000, 'single')!.annual).toBe(Math.round((95_000 - 3_350 - 3_200) * 0.032))
  })

  it('charges New York City residents the 2025 rate schedule on New York taxable income', () => {
    // The published schedule rounds its base amounts to dollars, so allow a dollar or two.
    const single = estimateLocalIncomeTax('36061', 100_000, 100_000, 'single')
    expect(Math.abs(single!.annual - (1_813 + (92_000 - 50_000) * 0.03876))).toBeLessThanOrEqual(2)
    const married = estimateLocalIncomeTax('36047', 200_000, 200_000, 'married_joint')
    expect(Math.abs(married!.annual - (3_264 + (183_950 - 90_000) * 0.03876))).toBeLessThanOrEqual(2)
    expect(estimateLocalIncomeTax('36081', 20_000, 20_000, 'head_of_household')!.annual).toBeGreaterThan(0)
  })

  it('charges Detroit residents 2.4 percent of income less $600 per exemption', () => {
    expect(estimateLocalIncomeTax('2622000', 70_000, 70_000, 'single')!.annual).toBe(Math.round((70_000 - 600) * 0.024))
    expect(estimateLocalIncomeTax('2622000', 120_000, 120_000, 'married_joint')!.annual).toBe(Math.round((120_000 - 1_200) * 0.024))
  })

  it('charges Philadelphia residents the wage tax on gross wages, before retirement contributions', () => {
    expect(estimateLocalIncomeTax('42101', 100_000, 90_000, 'single')!.annual).toBe(Math.round(100_000 * 0.03735))
  })

  it('marks Anne Arundel and Frederick, which tax by bracket, as an approximation', () => {
    const tax = estimateLocalIncomeTax('24003', 100_000, 100_000, 'single')
    expect(tax!.approximate).toBe(true)
    expect(tax!.annual).toBeGreaterThan(2_000)
  })

  it('returns no amount where the tax is only flagged or absent', () => {
    expect(estimateLocalIncomeTax('48201', 100_000, 100_000, 'single')).toBeNull()
    expect(estimateLocalIncomeTax('2634000', 100_000, 100_000, 'single')).toBeNull()
    expect(estimateLocalIncomeTax('39', 100_000, 100_000, 'single')).toBeNull()
  })
})

describe('describing the local tax', () => {
  it('explains in one sentence what the take-home subtracts', () => {
    const note = describeLocalIncomeTax('24031', 165_000, 165_000, 'head_of_household')!
    expect(note).toContain('Montgomery County')
    expect(note).toContain('3.2%')
    expect(note).toMatch(/is in your take-home/)
    expect(describeLocalIncomeTax('36061', 100_000, 100_000, 'single')).toContain('New York City')
    expect(describeLocalIncomeTax('2622000', 70_000, 70_000, 'single')).toContain('Detroit')
  })

  it('says a flagged city tax is not in the take-home', () => {
    expect(describeLocalIncomeTax('2634000', 100_000, 100_000, 'single')).toMatch(/Grand Rapids.*not in your take-home/)
    expect(describeLocalIncomeTax('39', 100_000, 100_000, 'single')).toMatch(/Ohio.*not in your take-home/)
  })

  it('gives a state-level note when only the state is known', () => {
    expect(describeLocalIncomeTaxNote('MD')).toContain('2.25% to 3.3%')
    expect(describeLocalIncomeTaxNote('NY')).toContain('New York City')
    expect(describeLocalIncomeTaxNote('MI')).toContain('Detroit')
    expect(describeLocalIncomeTaxNote('PA')).toContain('Philadelphia')
    expect(describeLocalIncomeTaxNote('OH')).toContain('Ohio')
    expect(describeLocalIncomeTaxNote('MO')).toContain('Kansas City')
    expect(describeLocalIncomeTaxNote('TX')).toBeNull()
  })
})

describe('take-home with a local tax', () => {
  const base = { filingStatus: 'single', state: 'MD' } as const

  it('subtracts Baltimore City tax from take-home and reports the line', () => {
    const without = estimateTakeHome({ ...base, grossIncome: 95_000 })
    const withLocal = estimateTakeHome({ ...base, grossIncome: 95_000, localTaxId: '24510' })
    expect(withLocal.local).toBe(2_830)
    expect(withLocal.localTax).toMatchObject({ name: 'Baltimore City', annual: 2_830, approximate: false })
    expect(withLocal.totalTax).toBeCloseTo(without.totalTax + 2_830, 2)
    expect(withLocal.takeHomeAnnual).toBeCloseTo(without.takeHomeAnnual - 2_830, 2)
    expect(without.local).toBe(0)
    expect(without.localTax).toBeNull()
  })

  it('ignores a local tax that belongs to another state than the one taxed', () => {
    const result = estimateTakeHome({ ...base, state: 'TX', grossIncome: 95_000, localTaxId: '24510' })
    expect(result.local).toBe(0)
    expect(result.localTax).toBeNull()
  })

  it('subtracts nothing for a flagged city', () => {
    const result = estimateTakeHome({ filingStatus: 'single', state: 'OH', grossIncome: 80_000, localTaxId: '39' })
    expect(result.local).toBe(0)
  })
})
