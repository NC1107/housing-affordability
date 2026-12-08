import { describe, expect, it } from 'vitest'
import { calculateStateIncomeTax, stateTaxableIncome } from '../stateTax'

// Comptroller of Maryland, 2026 Payment Voucher Worksheet: Schedule I and II, standard deduction, exemption chart.
describe('Maryland head of household', () => {
  it('uses the $6,700 deduction, the joint rate schedule and one $3,200 exemption', () => {
    expect(stateTaxableIncome(130_000, 'head_of_household', 'MD')).toBe(130_000 - 6_700 - 3_200)
    // Schedule II: $90 plus 4.75% of the excess over $3,000
    expect(calculateStateIncomeTax(130_000, 'head_of_household', 'MD')).toBeCloseTo(90 + 0.0475 * (120_100 - 3_000), 2)
  })

  it('keeps single filers on Schedule I with the $3,350 deduction', () => {
    const taxable = 130_000 - 3_350 - 800
    expect(calculateStateIncomeTax(130_000, 'single', 'MD')).toBeCloseTo(5_947.5 + 0.0525 * (taxable - 125_000), 2)
  })
})

describe('Maryland personal exemption phase-out', () => {
  const exemption = (wages: number, status: 'single' | 'married_joint' | 'head_of_household') => {
    const deduction = status === 'single' ? 3_350 : 6_700
    return wages - deduction - stateTaxableIncome(wages, status, 'MD')
  }

  it('steps down for single filers by federal AGI', () => {
    expect(exemption(100_000, 'single')).toBe(3_200)
    expect(exemption(100_001, 'single')).toBe(1_600)
    expect(exemption(125_000, 'single')).toBe(1_600)
    expect(exemption(125_001, 'single')).toBe(800)
    expect(exemption(150_000, 'single')).toBe(800)
    expect(exemption(150_001, 'single')).toBe(0)
  })

  it('uses the later thresholds for joint filers, two exemptions each', () => {
    expect(exemption(150_000, 'married_joint')).toBe(6_400)
    expect(exemption(160_000, 'married_joint')).toBe(3_200)
    expect(exemption(180_000, 'married_joint')).toBe(1_600)
    expect(exemption(200_001, 'married_joint')).toBe(0)
  })

  it('gives head of household the joint thresholds with a single exemption', () => {
    expect(exemption(150_000, 'head_of_household')).toBe(3_200)
    expect(exemption(160_000, 'head_of_household')).toBe(1_600)
    expect(exemption(190_000, 'head_of_household')).toBe(800)
    expect(exemption(210_000, 'head_of_household')).toBe(0)
  })
})
