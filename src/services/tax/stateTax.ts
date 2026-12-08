import { applyBrackets } from './progressive'
import { STATE_TAX_RULES } from './stateData'
import type { FilingStatus, PerFilingGroup, StateCode, StateTaxRule } from './types'

type Group = keyof PerFilingGroup<unknown>

function amountGroup(filingStatus: FilingStatus): Group {
  return filingStatus === 'married_joint' ? 'married' : 'single'
}

/** The column of the rate schedule and phase-out thresholds that applies; head of household shares the joint one in some states. */
function scheduleGroup(rule: StateTaxRule, filingStatus: FilingStatus): Group {
  if (filingStatus === 'head_of_household' && rule.headOfHouseholdUsesJointSchedule) return 'married'
  return amountGroup(filingStatus)
}

function exemptionAfterPhaseOut(rule: StateTaxRule, filingStatus: FilingStatus, incomeTaxWages: number): number {
  const full = rule.personalExemption[amountGroup(filingStatus)]
  const phaseOut = rule.exemptionPhaseOut
  if (!phaseOut) return full
  const group = scheduleGroup(rule, filingStatus)
  if (phaseOut.kind === 'linear') {
    return Math.max(0, full - Math.max(0, incomeTaxWages - phaseOut.start[group]) * phaseOut.rate)
  }
  const tier = phaseOut.tiers[group].find((candidate) => incomeTaxWages <= candidate.upTo)
  return full * (tier?.share ?? 0)
}

/** Taxable income under a state's rules: wages less the standard deduction and any personal exemption left after phase-out. */
export function stateTaxableIncome(incomeTaxWages: number, filingStatus: FilingStatus, state: StateCode): number {
  const rule = STATE_TAX_RULES[state]
  if (!rule) throw new RangeError(`Unknown state: ${state}`)

  const exemption = exemptionAfterPhaseOut(rule, filingStatus, incomeTaxWages)
  const deduction = filingStatus === 'head_of_household' && rule.headOfHouseholdDeduction !== undefined ? rule.headOfHouseholdDeduction : rule.standardDeduction[amountGroup(filingStatus)]
  return Math.max(0, incomeTaxWages - deduction - exemption)
}

export function calculateStateIncomeTax(
  incomeTaxWages: number,
  filingStatus: FilingStatus,
  state: StateCode
): number {
  const rule = STATE_TAX_RULES[state]
  if (!rule) throw new RangeError(`Unknown state: ${state}`)
  return applyBrackets(stateTaxableIncome(incomeTaxWages, filingStatus, state), rule.brackets[scheduleGroup(rule, filingStatus)])
}

/**
 * California State Disability Insurance for 2026: 1.3% of all wages, with no wage cap since 2024
 * (California EDD, "SDI withholding rate"). Other states run payroll programs too, such as New York
 * SDI and PFL and Washington PFML, and they are not modeled.
 */
export const CA_SDI_RATE = 0.013

export function calculateStatePayrollTax(wages: number, state: StateCode): number {
  return state === 'CA' ? wages * CA_SDI_RATE : 0
}
