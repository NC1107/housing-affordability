import type { FilingStatus, StateCode } from '../../types/tax'

export { STATE_CODES } from '../../types/tax'
export type { FilingStatus, StateCode }

export interface TakeHomeInput {
  grossIncome: number
  filingStatus: FilingStatus
  state: StateCode
  /** Retirement-style contributions: reduce income tax wages, not FICA wages. */
  preTaxDeductions?: number
  /**
   * Local income tax rule id from the home ZIP (see resolveLocalTaxId). Taken only when the rule belongs
   * to the state being taxed, so a state chosen by hand never picks up another state's city tax.
   */
  localTaxId?: string | null
}

export interface LocalTaxLine {
  /** County, city or New York City, as the line reads in the breakdown. */
  name: string
  /** Dollars per year, already rounded; equal to TakeHomeEstimate.local. */
  annual: number
  /** True where a representative rate stands in for a bracketed county tax. */
  approximate: boolean
  source: string
}

export interface TakeHomeEstimate {
  federal: number
  socialSecurity: number
  medicare: number
  additionalMedicare: number
  state: number
  /** State payroll taxes withheld from wages, such as California SDI. */
  statePayroll: number
  /** Local income tax subtracted from take-home, dollars per year; 0 when the locality is unknown, untaxed or not modeled. */
  local: number
  /** The breakdown line for the local tax, or null when none is subtracted. */
  localTax: LocalTaxLine | null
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
