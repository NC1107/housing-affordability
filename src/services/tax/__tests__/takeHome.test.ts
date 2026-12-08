import { describe, it, expect } from 'vitest'
import { estimateTakeHome, STATE_CODES, STATE_TAX_RULES } from '..'
import { SOCIAL_SECURITY_WAGE_BASE } from '../fica'
import type { FilingStatus, StateCode } from '..'

function estimate(
  grossIncome: number,
  filingStatus: FilingStatus = 'single',
  state: StateCode = 'TX',
  preTaxDeductions?: number
) {
  return estimateTakeHome({ grossIncome, filingStatus, state, preTaxDeductions })
}

describe('zero and invalid income', () => {
  it('returns all zeros for zero income', () => {
    expect(estimate(0, 'single', 'CA')).toEqual({
      federal: 0,
      socialSecurity: 0,
      medicare: 0,
      additionalMedicare: 0,
      state: 0,
      statePayroll: 0,
      local: 0,
      localTax: null,
      totalTax: 0,
      takeHomeAnnual: 0,
      takeHomeMonthly: 0,
      effectiveRate: 0,
    })
  })

  it('treats negative income as zero', () => {
    expect(estimate(-5000).takeHomeAnnual).toBe(0)
  })

  it('rejects non-finite income', () => {
    expect(() => estimate(Number.NaN)).toThrow(RangeError)
    expect(() => estimate(Infinity)).toThrow(RangeError)
  })
})

describe('federal income tax 2026', () => {
  it('single: no tax at the $16,100 standard deduction', () => {
    expect(estimate(16_100).federal).toBe(0)
  })

  it('single: $28,500 gross is exactly the top of the 10% bracket (12,400 x 10% = 1,240)', () => {
    expect(estimate(28_500).federal).toBe(1_240)
  })

  it('single: one dollar past the 10% bracket is taxed at 12%', () => {
    expect(estimate(28_501).federal).toBe(1_240.12)
  })

  it('single $75,000: 1,240 + 4,560 + 1,870 = 7,670', () => {
    expect(estimate(75_000).federal).toBe(7_670)
  })

  it('married_joint $150,000: taxable 117,800 = 2,480 + 9,120 + 3,740 = 15,340', () => {
    expect(estimate(150_000, 'married_joint').federal).toBe(15_340)
  })

  it('head_of_household $100,000: taxable 75,850 = 1,770 + 5,970 + 1,848 = 9,588', () => {
    expect(estimate(100_000, 'head_of_household').federal).toBe(9_588)
  })

  it('single at the top of the 35% bracket matches cumulative 192,979.25', () => {
    expect(estimate(656_700).federal).toBe(192_979.25)
  })

  it('single in the 37% bracket: $756,700 adds 37% of the extra 100,000', () => {
    expect(estimate(756_700).federal).toBe(229_979.25)
  })

  it('head_of_household at the 37% threshold matches Rev. Proc. 2025-32 base of 191,171', () => {
    expect(estimate(664_750, 'head_of_household').federal).toBe(191_171)
  })

  it('married_joint standard deduction is 32,200', () => {
    expect(estimate(32_200, 'married_joint').federal).toBe(0)
    expect(estimate(32_300, 'married_joint').federal).toBe(10)
  })

  it('head_of_household standard deduction is 24,150', () => {
    expect(estimate(24_150, 'head_of_household').federal).toBe(0)
  })

  it('single $300,000: 68,134.25 across all seven brackets', () => {
    expect(estimate(300_000).federal).toBe(68_134.25)
  })
})

describe('FICA 2026', () => {
  it('single $75,000: SS 4,650 and Medicare 1,087.50', () => {
    const result = estimate(75_000)
    expect(result.socialSecurity).toBe(4_650)
    expect(result.medicare).toBe(1_087.5)
    expect(result.additionalMedicare).toBe(0)
  })

  it('caps Social Security at 6.2% of the 184,500 wage base (11,439)', () => {
    expect(estimate(184_500).socialSecurity).toBe(11_439)
    expect(estimate(1_000_000).socialSecurity).toBe(11_439)
  })

  it('single $300,000: Medicare 4,350 and additional 0.9% x 100,000 = 900', () => {
    const result = estimate(300_000)
    expect(result.medicare).toBe(4_350)
    expect(result.additionalMedicare).toBe(900)
  })

  it('has no additional Medicare at exactly the single threshold of 200,000', () => {
    expect(estimate(200_000).additionalMedicare).toBe(0)
  })

  it('married_joint uses the 250,000 threshold: $260,000 gives 90', () => {
    expect(estimate(260_000, 'married_joint').additionalMedicare).toBe(90)
    expect(estimate(250_000, 'married_joint').additionalMedicare).toBe(0)
  })

  it('head_of_household uses the 200,000 threshold', () => {
    expect(estimate(210_000, 'head_of_household').additionalMedicare).toBe(90)
  })

  it('FICA ignores pre-tax retirement deductions', () => {
    const result = estimate(100_000, 'single', 'TX', 20_000)
    expect(result.socialSecurity).toBe(6_200)
    expect(result.medicare).toBe(1_450)
  })
})

describe('pre-tax deductions', () => {
  it('reduce federal tax: $75,000 with 5,000 deferred taxes 53,900 = 1,240 + 4,560 + 770 = 6,570', () => {
    expect(estimate(75_000, 'single', 'TX', 5_000).federal).toBe(6_570)
  })

  it('come out of take-home pay', () => {
    const withDeduction = estimate(75_000, 'single', 'TX', 5_000)
    expect(withDeduction.takeHomeAnnual).toBe(75_000 - 5_000 - withDeduction.totalTax)
  })

  it('cannot exceed gross income', () => {
    const result = estimate(10_000, 'single', 'TX', 50_000)
    expect(result.federal).toBe(0)
    expect(result.takeHomeAnnual).toBe(0 - result.totalTax)
  })

  it('reduce state tax too: Georgia $75,000 with 5,000 deferred is 58,000 x 5.19% = 3,010.20', () => {
    expect(estimate(75_000, 'single', 'GA', 5_000).state).toBe(3_010.2)
  })
})

describe('state income tax', () => {
  it('no-tax state: Texas charges nothing', () => {
    expect(estimate(250_000, 'single', 'TX').state).toBe(0)
  })

  it('no-tax state: Washington does not tax wages', () => {
    expect(estimate(250_000, 'single', 'WA').state).toBe(0)
  })

  it('flat-tax state: Georgia single $75,000 = (75,000 - 12,000) x 5.19% = 3,269.70', () => {
    expect(estimate(75_000, 'single', 'GA').state).toBe(3_269.7)
  })

  it('flat-tax state: Pennsylvania single $75,000 = 3.07% of everything = 2,302.50', () => {
    expect(estimate(75_000, 'single', 'PA').state).toBe(2_302.5)
  })

  it('flat-tax state: Colorado single $75,000 = (75,000 - 16,100) x 4.4% = 2,591.60', () => {
    expect(estimate(75_000, 'single', 'CO').state).toBe(2_591.6)
  })

  it('flat-tax state with exemption: Illinois single $75,000 = (75,000 - 2,925) x 4.95%', () => {
    expect(estimate(75_000, 'single', 'IL').state).toBe(3_567.71)
  })

  it('flat tax above a zero bracket: Idaho single $75,000 = (58,900 - 4,811) x 5.3%', () => {
    expect(estimate(75_000, 'single', 'ID').state).toBe(2_866.72)
  })

  it('progressive: California 2025 single $75,000 taxable 69,294 = 110.79 + 303.70 + 607.52 + 965.40 + 940.16 = 2,927.57', () => {
    expect(estimate(75_000, 'single', 'CA').state).toBe(2_927.57)
  })

  it('progressive: New York single $100,000 taxable 92,000 = 331.50 + 140.80 + 113.30 + 3,604.50 + 669.65 = 4,859.75', () => {
    expect(estimate(100_000, 'single', 'NY').state).toBe(4_859.75)
  })

  it('progressive: Minnesota married_joint $120,000 taxable 89,400 = 2,605.45 + 2,767.60 = 5,373.05', () => {
    expect(estimate(120_000, 'married_joint', 'MN').state).toBe(5_373.05)
  })

  it('progressive: Virginia single $60,000 taxable 50,320 = 60 + 60 + 600 + 1,915.90 = 2,635.90', () => {
    expect(estimate(60_000, 'single', 'VA').state).toBe(2_635.9)
  })

  it('Connecticut exemption is gone at $100,000: 200 + 1,800 + 2,750 = 4,750', () => {
    expect(estimate(100_000, 'single', 'CT').state).toBe(4_750)
  })

  it('Connecticut exemption partly phases out: $37,500 leaves 7,500, tax on 30,000 = 200 + 900 = 1,100', () => {
    expect(estimate(37_500, 'single', 'CT').state).toBe(1_100)
  })

  it('head_of_household uses the single schedule at the state level', () => {
    expect(estimate(75_000, 'head_of_household', 'VA').state).toBe(
      estimate(75_000, 'single', 'VA').state
    )
  })

  it('DC head of household $165,000: taxable 142,500 = 400 + 1,800 + 1,300 + 7,012.50 = 10,512.50 (OTR notice for 2026: deduction 22,500, rates over 60,000 at 8.5%)', () => {
    expect(estimate(165_000, 'head_of_household', 'DC').state).toBe(10_512.5)
  })

  it('DC single and joint use the District deductions of 15,000 and 30,000, not the federal ones', () => {
    expect(estimate(100_000, 'single', 'DC').state).toBe(400 + 1_800 + 1_300 + (85_000 - 60_000) * 0.085)
    expect(estimate(200_000, 'married_joint', 'DC').state).toBe(400 + 1_800 + 1_300 + (170_000 - 60_000) * 0.085)
  })

  it('married_joint uses the joint schedule at the state level: Georgia $75,000 = (75,000 - 24,000) x 5.19% = 2,646.90', () => {
    expect(estimate(75_000, 'married_joint', 'GA').state).toBe(2_646.9)
  })

  it('is zero for incomes under the state deduction', () => {
    expect(estimate(10_000, 'single', 'GA').state).toBe(0)
  })
})

describe('totals', () => {
  it('single $75,000 in Georgia sums every component', () => {
    const result = estimate(75_000, 'single', 'GA')
    expect(result.totalTax).toBe(7_670 + 4_650 + 1_087.5 + 0 + 3_269.7)
    expect(result.takeHomeAnnual).toBe(75_000 - 16_677.2)
    expect(result.takeHomeMonthly).toBe(Math.round((58_322.8 / 12) * 100) / 100)
    expect(result.effectiveRate).toBeCloseTo(16_677.2 / 75_000, 10)
    expect(result.local).toBe(0)
  })

  it('take-home never decreases when income rises', () => {
    let previous = -1
    for (let income = 0; income <= 400_000; income += 2_500) {
      const { takeHomeAnnual } = estimate(income, 'single', 'NY')
      expect(takeHomeAnnual).toBeGreaterThanOrEqual(previous)
      previous = takeHomeAnnual
    }
  })

  it('computes every state and filing status without error', () => {
    const statuses: FilingStatus[] = ['single', 'married_joint', 'head_of_household']
    for (const state of STATE_CODES) {
      for (const status of statuses) {
        for (const income of [0, 30_000, 90_000, 250_000, 2_000_000]) {
          const result = estimate(income, status, state)
          expect(Number.isFinite(result.takeHomeAnnual)).toBe(true)
          expect(result.state).toBeGreaterThanOrEqual(0)
          expect(result.effectiveRate).toBeLessThan(0.6)
        }
      }
    }
  })
})

describe('state data integrity', () => {
  it('covers 50 states plus DC', () => {
    expect(STATE_CODES).toHaveLength(51)
    expect(Object.keys(STATE_TAX_RULES).sort()).toEqual([...STATE_CODES].sort())
  })

  it.each(STATE_CODES)('%s has a source URL, a tax year and ordered brackets', (code) => {
    const rule = STATE_TAX_RULES[code]
    expect(rule.source).toMatch(/^https:\/\//)
    expect([2025, 2026]).toContain(rule.taxYear)
    for (const brackets of [rule.brackets.single, rule.brackets.married]) {
      if (brackets.length === 0) continue
      expect(brackets[0].from).toBe(0)
      brackets.forEach((bracket, i) => {
        expect(bracket.ratePct).toBeGreaterThanOrEqual(0)
        expect(bracket.ratePct).toBeLessThan(15)
        if (i > 0) expect(bracket.from).toBeGreaterThan(brackets[i - 1].from)
      })
    }
  })

  it('marks only the states without published 2026 figures as taxYear 2025', () => {
    const fallbacks = STATE_CODES.filter((code) => STATE_TAX_RULES[code].taxYear === 2025)
    expect(fallbacks).toEqual(['CA', 'MA'])
  })
})

describe('state tax at the deduction boundary', () => {
  it.each(STATE_CODES)('%s charges nothing at exactly the standard deduction plus exemption', (code) => {
    const rule = STATE_TAX_RULES[code]
    for (const [group, status] of [['single', 'single'], ['married', 'married_joint']] as const) {
      const threshold = rule.standardDeduction[group] + rule.personalExemption[group]
      expect(estimate(threshold, status, code).state).toBe(0)
    }
  })

  it.each(STATE_CODES)('%s charges tax well above the deduction unless it has no wage tax', (code) => {
    const taxed = STATE_TAX_RULES[code].brackets.single.some((bracket) => bracket.ratePct > 0)
    expect(estimate(250_000, 'single', code).state > 0).toBe(taxed)
  })

  it('Georgia taxes the first dollar above the deduction at 5.19%', () => {
    expect(estimate(12_100, 'single', 'GA').state).toBe(5.19)
  })
})

describe('top state brackets', () => {
  it.each([
    ['CA', 10_000_000],
    ['NY', 30_000_000],
  ] as const)('%s marginal rate above the last threshold equals the top rate', (code, income) => {
    const top = STATE_TAX_RULES[code].brackets.single.at(-1)!.ratePct
    const extra = estimate(income + 10_000, 'single', code).state - estimate(income, 'single', code).state
    expect(extra).toBeCloseTo(10_000 * (top / 100), 1)
  })

  it('Illinois at $10M is a flat 4.95% after the exemption', () => {
    expect(estimate(10_000_000, 'single', 'IL').state).toBeCloseTo((10_000_000 - 2925) * 0.0495, 2)
  })
})

describe('exemption phase-outs', () => {
  it('Connecticut single exemption is fully gone at $45,000: 200 + 1,575 = 1,775', () => {
    expect(estimate(44_999, 'single', 'CT').state).toBeLessThan(1775)
    expect(estimate(45_000, 'single', 'CT').state).toBe(1775)
    expect(estimate(60_000, 'single', 'CT').state).toBeGreaterThan(1775)
  })

  it('Connecticut joint exemption is fully gone at $72,000: 400 + 2,340 = 2,740', () => {
    expect(estimate(72_000, 'married_joint', 'CT').state).toBe(2740)
  })

  it('Connecticut tax never falls as income rises through the phase-out', () => {
    let previous = 0
    for (let income = 0; income <= 120_000; income += 500) {
      const tax = estimate(income, 'single', 'CT').state
      expect(tax).toBeGreaterThanOrEqual(previous)
      previous = tax
    }
  })

  it('Illinois has no phase-out: the exemption applies at any income', () => {
    expect(estimate(1_000_000, 'single', 'IL').state).toBeCloseTo((1_000_000 - 2925) * 0.0495, 2)
  })
})

describe('extreme inputs', () => {
  it('handles $10M of income in every state without NaN or negative components', () => {
    for (const state of STATE_CODES) {
      const result = estimate(10_000_000, 'married_joint', state)
      for (const value of Object.values(result)) if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true)
      expect(result.takeHomeAnnual).toBeGreaterThan(0)
    }
  })

  it('caps a pre-tax deduction larger than income at the income', () => {
    const capped = estimate(50_000, 'single', 'GA', 50_000)
    const over = estimate(50_000, 'single', 'GA', 5_000_000)
    expect(over).toEqual(capped)
    expect(over.federal).toBe(0)
    expect(over.state).toBe(0)
  })

  it('ignores negative pre-tax deductions', () => {
    expect(estimate(80_000, 'single', 'GA', -10_000)).toEqual(estimate(80_000, 'single', 'GA', 0))
  })

  it('rejects a non-finite pre-tax deduction', () => {
    expect(() => estimate(80_000, 'single', 'GA', Number.NaN)).toThrow(RangeError)
  })
})

describe('invariants across statuses, states and incomes', () => {
  const statuses: FilingStatus[] = ['single', 'married_joint', 'head_of_household']
  const incomes = [
    ...Array.from({ length: 121 }, (_, i) => i * 5_000),
    SOCIAL_SECURITY_WAGE_BASE - 1,
    SOCIAL_SECURITY_WAGE_BASE,
    SOCIAL_SECURITY_WAGE_BASE + 1,
  ].sort((a, b) => a - b)

  it('components sum to the total and take-home equals gross minus total', () => {
    for (const state of STATE_CODES) {
      for (const status of statuses) {
        for (const income of incomes) {
          const r = estimate(income, status, state)
          expect(Math.abs(r.totalTax - (r.federal + r.socialSecurity + r.medicare + r.additionalMedicare + r.state + r.statePayroll + r.local))).toBeLessThan(0.011)
          expect(Math.abs(r.takeHomeAnnual - (income - r.totalTax))).toBeLessThan(0.011)
          expect(Math.abs(r.takeHomeMonthly - r.takeHomeAnnual / 12)).toBeLessThan(0.011)
        }
      }
    }
  })

  it('keeps every rate within 0 and 1 and every component non-negative', () => {
    for (const state of STATE_CODES) {
      for (const status of statuses) {
        for (const income of incomes) {
          const r = estimate(income, status, state)
          expect(r.effectiveRate).toBeGreaterThanOrEqual(0)
          expect(r.effectiveRate).toBeLessThan(1)
          for (const value of [r.federal, r.socialSecurity, r.medicare, r.additionalMedicare, r.state]) {
            expect(value).toBeGreaterThanOrEqual(0)
          }
          expect(r.takeHomeAnnual).toBeGreaterThanOrEqual(0)
        }
      }
    }
  })

  it('never lowers take-home pay when income rises, including across the Social Security wage base', () => {
    const dense = [...Array.from({ length: 241 }, (_, i) => i * 2_500), ...Array.from({ length: 201 }, (_, i) => SOCIAL_SECURITY_WAGE_BASE - 100 + i)].sort((a, b) => a - b)
    for (const state of STATE_CODES) {
      for (const status of statuses) {
        let previous = -1
        for (const income of dense) {
          const { takeHomeAnnual } = estimate(income, status, state)
          expect(takeHomeAnnual).toBeGreaterThanOrEqual(previous)
          previous = takeHomeAnnual
        }
      }
    }
  })

  it('stops Social Security withholding at the wage base', () => {
    const atBase = estimate(SOCIAL_SECURITY_WAGE_BASE, 'single', 'TX').socialSecurity
    expect(estimate(SOCIAL_SECURITY_WAGE_BASE + 100_000, 'single', 'TX').socialSecurity).toBe(atBase)
    expect(estimate(SOCIAL_SECURITY_WAGE_BASE - 1_000, 'single', 'TX').socialSecurity).toBeLessThan(atBase)
  })
})

describe('California SDI', () => {
  it('takes 1.3% of all wages with no cap: $400,000 married pays $5,200 a year, about $433 a month', () => {
    const ca = estimate(400_000, 'married_joint', 'CA')
    expect(ca.statePayroll).toBe(5200)
    expect(estimate(400_000, 'married_joint', 'TX').statePayroll).toBe(0)
    expect(ca.totalTax - ca.federal - ca.socialSecurity - ca.medicare - ca.additionalMedicare - ca.state).toBeCloseTo(5200, 2)
  })

  it('lowers take-home pay by exactly the SDI against the same wages without it', () => {
    const withSdi = estimate(95_000, 'single', 'CA')
    expect(withSdi.statePayroll).toBe(1235)
    expect(withSdi.takeHomeAnnual).toBe(95_000 - withSdi.totalTax)
  })
})
