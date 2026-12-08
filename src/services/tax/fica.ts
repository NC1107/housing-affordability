import type { FilingStatus } from './types'

/** SSA contribution and benefit base for 2026, https://www.ssa.gov/oact/cola/cbb.html */
export const SOCIAL_SECURITY_WAGE_BASE = 184_500
export const SOCIAL_SECURITY_RATE = 0.062
export const MEDICARE_RATE = 0.0145
export const ADDITIONAL_MEDICARE_RATE = 0.009

/** Statutory thresholds, not indexed for inflation. */
export const ADDITIONAL_MEDICARE_THRESHOLD: Record<FilingStatus, number> = {
  single: 200_000,
  married_joint: 250_000,
  head_of_household: 200_000,
}

export interface FicaTax {
  socialSecurity: number
  medicare: number
  additionalMedicare: number
}

export function calculateFica(wages: number, filingStatus: FilingStatus): FicaTax {
  return {
    socialSecurity: Math.min(wages, SOCIAL_SECURITY_WAGE_BASE) * SOCIAL_SECURITY_RATE,
    medicare: wages * MEDICARE_RATE,
    additionalMedicare:
      Math.max(0, wages - ADDITIONAL_MEDICARE_THRESHOLD[filingStatus]) * ADDITIONAL_MEDICARE_RATE,
  }
}
