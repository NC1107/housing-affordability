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

export interface LinearExemptionPhaseOut {
  kind: 'linear'
  /** Income at which the exemption starts shrinking. */
  start: PerFilingGroup<number>
  /** Dollars of exemption lost per dollar of income above start. */
  rate: number
}

/** Exemption cut to a share of its full amount in steps; income above the last step gets none. */
export interface SteppedExemptionPhaseOut {
  kind: 'steps'
  /** Highest income at which each share of the exemption still applies, lowest first. */
  tiers: PerFilingGroup<readonly { upTo: number; share: number }[]>
}

export type ExemptionPhaseOut = LinearExemptionPhaseOut | SteppedExemptionPhaseOut

export interface StateTaxRule {
  name: string
  taxYear: 2025 | 2026
  source: string
  brackets: PerFilingGroup<readonly Bracket[]>
  standardDeduction: PerFilingGroup<number>
  /** Head of household deduction where the state sets its own amount; otherwise head of household uses the single column. */
  headOfHouseholdDeduction?: number
  /** True where head of household files on the joint rate schedule and phase-out thresholds, with one person's exemption. */
  headOfHouseholdUsesJointSchedule?: boolean
  personalExemption: PerFilingGroup<number>
  exemptionPhaseOut?: ExemptionPhaseOut
}
