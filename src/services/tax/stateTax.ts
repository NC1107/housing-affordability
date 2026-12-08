import { applyBrackets } from './progressive'
import { STATE_TAX_RULES } from './stateData'
import type { FilingStatus, StateCode } from './types'

/** Taxable income under a state's rules: wages less the standard deduction and any personal exemption left after phase-out. */
export function stateTaxableIncome(incomeTaxWages: number, filingStatus: FilingStatus, state: StateCode): number {
  const rule = STATE_TAX_RULES[state]
  if (!rule) throw new RangeError(`Unknown state: ${state}`)

  const group = filingStatus === 'married_joint' ? 'married' : 'single'

  let exemption = rule.personalExemption[group]
  if (rule.exemptionPhaseOut) {
    const excess = Math.max(0, incomeTaxWages - rule.exemptionPhaseOut.start[group])
    exemption = Math.max(0, exemption - excess * rule.exemptionPhaseOut.rate)
  }

  const deduction = filingStatus === 'head_of_household' && rule.headOfHouseholdDeduction !== undefined ? rule.headOfHouseholdDeduction : rule.standardDeduction[group]
  return Math.max(0, incomeTaxWages - deduction - exemption)
}

export function calculateStateIncomeTax(
  incomeTaxWages: number,
  filingStatus: FilingStatus,
  state: StateCode
): number {
  const rule = STATE_TAX_RULES[state]
  if (!rule) throw new RangeError(`Unknown state: ${state}`)
  const group = filingStatus === 'married_joint' ? 'married' : 'single'
  return applyBrackets(stateTaxableIncome(incomeTaxWages, filingStatus, state), rule.brackets[group])
}

/**
 * California State Disability Insurance for 2026: 1.3% of all wages, with no wage cap since 2024
 * (California EDD, "SDI withholding rate"). Other states' payroll programs are smaller and not modeled.
 */
export const CA_SDI_RATE = 0.013

export function calculateStatePayrollTax(wages: number, state: StateCode): number {
  return state === 'CA' ? wages * CA_SDI_RATE : 0
}
