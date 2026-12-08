import type { FilingStatus, StateCode } from '../../types/tax'

export { STATE_CODES } from '../../types/tax'
export type { FilingStatus, StateCode }

export interface TakeHomeInput {
  grossIncome: number
  filingStatus: FilingStatus
  state: StateCode
  /** Retirement-style contributions: reduce income tax wages, not FICA wages. */
  preTaxDeductions?: number
}

export interface TakeHomeEstimate {
  federal: number
  socialSecurity: number
  medicare: number
  additionalMedicare: number
  state: number
  /** State payroll taxes withheld from wages, such as California SDI. */
  statePayroll: number
  local: 0
  totalTax: number
  takeHomeAnnual: number
  takeHomeMonthly: number
  /** totalTax divided by grossIncome, as a fraction (0.25 means 25%). */
  effectiveRate: number
}

/** Lower bound of a bracket's taxable income range, with its rate in percent. */
export interface Bracket {
  from: number
  ratePct: number
}

export interface PerFilingGroup<T> {
  single: T
  married: T
}

export interface ExemptionPhaseOut {
  /** Income at which the exemption starts shrinking. */
  start: PerFilingGroup<number>
  /** Dollars of exemption lost per dollar of income above start. */
  rate: number
}

export interface StateTaxRule {
  name: string
  taxYear: 2025 | 2026
  source: string
  brackets: PerFilingGroup<readonly Bracket[]>
  standardDeduction: PerFilingGroup<number>
  /** Head of household deduction where the state sets its own amount; otherwise head of household uses the single column. */
  headOfHouseholdDeduction?: number
  personalExemption: PerFilingGroup<number>
  exemptionPhaseOut?: ExemptionPhaseOut
}
