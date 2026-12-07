import { applyBrackets } from './progressive'
import type { Bracket, FilingStatus } from './types'

/** Rev. Proc. 2025-32, https://www.irs.gov/pub/irs-drop/rp-25-32.pdf */
export const FEDERAL_STANDARD_DEDUCTION: Record<FilingStatus, number> = {
  single: 16_100,
  married_joint: 32_200,
  head_of_household: 24_150,
}

export const FEDERAL_BRACKETS: Record<FilingStatus, readonly Bracket[]> = {
  single: [
    { from: 0, ratePct: 10 },
    { from: 12_400, ratePct: 12 },
    { from: 50_400, ratePct: 22 },
    { from: 105_700, ratePct: 24 },
    { from: 201_775, ratePct: 32 },
    { from: 256_225, ratePct: 35 },
    { from: 640_600, ratePct: 37 },
  ],
  married_joint: [
    { from: 0, ratePct: 10 },
    { from: 24_800, ratePct: 12 },
    { from: 100_800, ratePct: 22 },
    { from: 211_400, ratePct: 24 },
    { from: 403_550, ratePct: 32 },
    { from: 512_450, ratePct: 35 },
    { from: 768_700, ratePct: 37 },
  ],
  head_of_household: [
    { from: 0, ratePct: 10 },
    { from: 17_700, ratePct: 12 },
    { from: 67_450, ratePct: 22 },
    { from: 105_700, ratePct: 24 },
    { from: 201_750, ratePct: 32 },
    { from: 256_200, ratePct: 35 },
    { from: 640_600, ratePct: 37 },
  ],
}

export function calculateFederalIncomeTax(
  incomeTaxWages: number,
  filingStatus: FilingStatus
): number {
  const taxable = Math.max(0, incomeTaxWages - FEDERAL_STANDARD_DEDUCTION[filingStatus])
  return applyBrackets(taxable, FEDERAL_BRACKETS[filingStatus])
}
