import { calculateFederalIncomeTax } from './federal'
import { estimateLocalIncomeTax, localTaxState } from './localTax'
import { calculateFica } from './fica'
import { roundCents } from './progressive'
import { calculateStateIncomeTax, calculateStatePayrollTax } from './stateTax'
import type { TakeHomeEstimate, TakeHomeInput } from './types'

export function estimateTakeHome(input: TakeHomeInput): TakeHomeEstimate {
  const { grossIncome, filingStatus, state } = input
  const preTaxDeductions = input.preTaxDeductions ?? 0
  if (!Number.isFinite(grossIncome) || !Number.isFinite(preTaxDeductions)) {
    throw new RangeError('grossIncome and preTaxDeductions must be finite numbers')
  }

  const gross = Math.max(0, grossIncome)
  const deductions = Math.min(gross, Math.max(0, preTaxDeductions))
  const incomeTaxWages = gross - deductions

  const fica = calculateFica(gross, filingStatus)
  const federal = roundCents(calculateFederalIncomeTax(incomeTaxWages, filingStatus))
  const socialSecurity = roundCents(fica.socialSecurity)
  const medicare = roundCents(fica.medicare)
  const additionalMedicare = roundCents(fica.additionalMedicare)
  const stateTax = roundCents(calculateStateIncomeTax(incomeTaxWages, filingStatus, state))

  const statePayroll = roundCents(calculateStatePayrollTax(gross, state))

  const localTax = input.localTaxId && localTaxState(input.localTaxId) === state
    ? estimateLocalIncomeTax(input.localTaxId, gross, incomeTaxWages, filingStatus)
    : null
  const local = localTax?.annual ?? 0

  const totalTax = roundCents(federal + socialSecurity + medicare + additionalMedicare + stateTax + statePayroll + local)
  const takeHomeAnnual = roundCents(gross - deductions - totalTax)

  return {
    federal,
    socialSecurity,
    medicare,
    additionalMedicare,
    state: stateTax,
    statePayroll,
    local,
    localTax,
    totalTax,
    takeHomeAnnual,
    takeHomeMonthly: roundCents(takeHomeAnnual / 12),
    effectiveRate: gross > 0 ? totalTax / gross : 0,
  }
}
