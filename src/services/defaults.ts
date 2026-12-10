import type { AffordabilityInputs } from '../types'

export const DEFAULT_AFFORDABILITY: AffordabilityInputs = {
  annualIncome: null,
  filingStatus: 'single',
  residenceState: null,
  residenceLocalTax: null,
  tenure: 'buy',
  comfortPct: 30,
  cashForDownPayment: null,
  assumedDownPct: 20,
  closingCostPct: 3,
  interestRate: 6.5,
  loanTermYears: 30,
  propertyTaxRate: null,
  annualInsurance: null,
  monthlyDebts: 0,
  hoaMonthly: 0,
  frontDtiPct: null,
  backDtiPct: 43,
  currentRent: null,
  monthlySpending: 0,
  includeSpending: false,
  manualMaxPrice: null,
}

export const MAX_ANNUAL_INCOME = 10_000_000

/** Range of the assumed down payment; zero is allowed because some loans take nothing down. */
export const MIN_DOWN_PCT_INPUT = 0
export const MAX_DOWN_PCT = 50

export interface DtiPreset {
  id: 'standard' | 'conservative'
  label: string
  frontDtiPct: number | null
  backDtiPct: number
}

/** Standard is the qualified-mortgage back-end line; conservative is the older 28/36 rule of thumb. */
export const DTI_PRESETS: readonly DtiPreset[] = [
  { id: 'standard', label: 'Standard (43%)', frontDtiPct: null, backDtiPct: 43 },
  { id: 'conservative', label: 'Conservative (28/36)', frontDtiPct: 28, backDtiPct: 36 },
]

export function dtiPresetOf(inputs: Pick<AffordabilityInputs, 'frontDtiPct' | 'backDtiPct'>): DtiPreset | null {
  return DTI_PRESETS.find((p) => p.frontDtiPct === inputs.frontDtiPct && p.backDtiPct === inputs.backDtiPct) ?? null
}

/** Short name for the lender limit in use, such as "43% DTI". */
export function describeDti(inputs: Pick<AffordabilityInputs, 'frontDtiPct' | 'backDtiPct'>): string {
  const preset = dtiPresetOf(inputs)
  if (preset?.id === 'standard') return `${inputs.backDtiPct}% DTI`
  if (inputs.frontDtiPct === null) return `${inputs.backDtiPct}% DTI`
  return `${inputs.frontDtiPct}/${inputs.backDtiPct} DTI`
}
