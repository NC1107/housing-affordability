export type FilingStatus = 'single' | 'married_joint' | 'head_of_household'

export const STATE_CODES = [
  'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN',
  'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH',
  'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT',
  'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
] as const

export type StateCode = (typeof STATE_CODES)[number]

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
  personalExemption: PerFilingGroup<number>
  exemptionPhaseOut?: ExemptionPhaseOut
}
