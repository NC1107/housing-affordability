import type { AffordabilityInputs } from '../types'

export const DEFAULT_AFFORDABILITY: AffordabilityInputs = {
  annualIncome: 47000,
  filingStatus: 'single',
  residenceState: null,
  tenure: 'buy',
  comfortPct: 30,
  downPaymentPct: 20,
  interestRate: 6.5,
  loanTermYears: 30,
  propertyTaxRate: 1.1,
  annualInsurance: 1500,
  monthlyDebts: 0,
  hoaMonthly: 0,
  frontDtiPct: 28,
  backDtiPct: 36,
  monthlySpending: 0,
  includeSpending: false,
  manualMaxPrice: null,
}

export const MAX_ANNUAL_INCOME = 10_000_000
