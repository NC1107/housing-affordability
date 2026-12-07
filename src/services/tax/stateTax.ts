import { applyBrackets } from './progressive'
import { STATE_TAX_RULES } from './stateData'
import type { FilingStatus, StateCode } from './types'

export function calculateStateIncomeTax(
  incomeTaxWages: number,
  filingStatus: FilingStatus,
  state: StateCode
): number {
  const rule = STATE_TAX_RULES[state]
  if (!rule) throw new RangeError(`Unknown state: ${state}`)

  const group = filingStatus === 'married_joint' ? 'married' : 'single'

  let exemption = rule.personalExemption[group]
  if (rule.exemptionPhaseOut) {
    const excess = Math.max(0, incomeTaxWages - rule.exemptionPhaseOut.start[group])
    exemption = Math.max(0, exemption - excess * rule.exemptionPhaseOut.rate)
  }

  const taxable = Math.max(0, incomeTaxWages - rule.standardDeduction[group] - exemption)
  return applyBrackets(taxable, rule.brackets[group])
}
