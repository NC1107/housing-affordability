import type { AffordabilityInputs } from '../../types'

/** Default affordability inputs for tests: single filer in Texas, so no state income tax. */
export function makeInputs(overrides: Partial<AffordabilityInputs> = {}): AffordabilityInputs {
  return {
    annualIncome: 75000,
    filingStatus: 'single',
    residenceState: 'TX',
    residenceLocalTax: null,
    tenure: 'buy',
    comfortPct: 30,
    cashForDownPayment: null,
    assumedDownPct: 20,
    closingCostPct: 3,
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
    currentRent: null,
    ...overrides,
  }
}
