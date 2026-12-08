import type { AffordabilityInputs, AffordabilityTier, HousingDataEntry } from '../types'
import { getHousingBudget } from './budget'

const PMI_RATE = 0.007

/**
 * Standard amortization formula.
 * Returns monthly principal + interest payment.
 */
export function calculateMonthlyPayment(
  principal: number,
  annualRate: number,
  termYears: number
): number {
  if (principal <= 0) return 0
  if (annualRate <= 0) return principal / (termYears * 12)

  const monthlyRate = annualRate / 100 / 12
  const numPayments = termYears * 12
  return (
    (principal * monthlyRate * Math.pow(1 + monthlyRate, numPayments)) /
    (Math.pow(1 + monthlyRate, numPayments) - 1)
  )
}

/**
 * Full monthly housing cost: P&I + property tax + insurance + PMI + HOA.
 */
export function calculateFullMonthlyPayment(
  homePrice: number,
  inputs: AffordabilityInputs
): { total: number; principal: number; tax: number; insurance: number; pmi: number; hoa: number } {
  const loanAmount = homePrice * (1 - inputs.downPaymentPct / 100)
  const principal = calculateMonthlyPayment(loanAmount, inputs.interestRate, inputs.loanTermYears)
  const taxRate = inputs.propertyTaxRate / 100
  const tax = (homePrice * taxRate) / 12
  const insurance = inputs.annualInsurance / 12
  const pmi = inputs.downPaymentPct < 20 ? (loanAmount * PMI_RATE) / 12 : 0
  const hoa = inputs.hoaMonthly

  return {
    total: principal + tax + insurance + pmi + hoa,
    principal,
    tax,
    insurance,
    pmi,
    hoa,
  }
}

/** Largest price whose full monthly cost stays at or under the given monthly budget. */
function priceForMonthlyBudget(monthlyBudget: number, inputs: AffordabilityInputs): number {
  if (monthlyBudget <= 0) return 0
  let low = 0
  let high = (inputs.annualIncome ?? 0) * 10
  for (let i = 0; i < 50; i++) {
    const mid = (low + high) / 2
    if (calculateFullMonthlyPayment(mid, inputs).total < monthlyBudget) low = mid
    else high = mid
  }
  return Math.round((low + high) / 2)
}

/**
 * Lender maximum price: housing cost is capped by the front-end DTI limit on gross income,
 * and housing plus other debts by the back-end limit.
 */
export function calculateMaxHomePrice(inputs: AffordabilityInputs): number {
  const budget = getHousingBudget(inputs)
  return budget ? priceForMonthlyBudget(budget.lenderMaxMonthly, inputs) : 0
}

/** Price whose full monthly cost is the comfortable share of take-home pay. */
export function calculateComfortablePrice(inputs: AffordabilityInputs): number {
  const budget = getHousingBudget(inputs)
  return budget ? priceForMonthlyBudget(budget.comfortableMonthly, inputs) : 0
}

/**
 * Get the effective max home price - either user-set manual price or the lender maximum.
 */
export function getEffectiveMaxPrice(inputs: AffordabilityInputs): number | null {
  if (inputs.useManualMaxPrice && inputs.manualMaxPrice !== null && inputs.manualMaxPrice > 0) {
    return inputs.manualMaxPrice
  }
  if (!inputs.annualIncome || inputs.annualIncome <= 0) return null
  return calculateMaxHomePrice(inputs)
}

/** Highest monthly rent at the lender-style limit and at the comfortable share of take-home. */
export function getRentBudgets(inputs: AffordabilityInputs): { lenderMax: number; comfortable: number } | null {
  const budget = getHousingBudget(inputs)
  return budget ? { lenderMax: budget.lenderMaxMonthly, comfortable: budget.comfortableMonthly } : null
}

const MINIMUM_MONTHLY_CUSHION = 500

/**
 * Tier for a monthly housing cost (mortgage payment or rent).
 * - affordable: within the comfortable budget (comfortPct of take-home pay)
 * - stretch: above comfortable but within the lender maximum (DTI limits on gross income)
 * - unaffordable: above the lender maximum
 *
 * When includeSpending is on, the cash left from take-home pay after housing, debts and
 * spending can lower the tier: a 15% cushion for affordable, 25% for stretch, and at least $500.
 */
export function getCostTier(monthlyCost: number | null, inputs: AffordabilityInputs): AffordabilityTier {
  const budget = getHousingBudget(inputs)
  if (monthlyCost === null || !budget) return 'unknown'

  let tier: AffordabilityTier
  if (monthlyCost <= budget.comfortableMonthly) tier = 'affordable'
  else if (monthlyCost <= budget.lenderMaxMonthly) tier = 'stretch'
  else tier = 'unaffordable'

  if (inputs.includeSpending && inputs.monthlySpending > 0) {
    const takeHomeMonthly = budget.takeHome.takeHomeMonthly
    const remaining = takeHomeMonthly - monthlyCost - inputs.monthlyDebts - inputs.monthlySpending
    const remainingPct = remaining / takeHomeMonthly

    if (remaining < MINIMUM_MONTHLY_CUSHION) tier = 'unaffordable'
    else if (remainingPct < 0.15 && tier === 'affordable') tier = 'stretch'
    if (remainingPct < 0.25 && tier === 'stretch') tier = 'unaffordable'
  }

  return tier
}

export function getAffordabilityTier(homePrice: number | null, inputs: AffordabilityInputs): AffordabilityTier {
  if (homePrice === null) return 'unknown'
  return getCostTier(calculateFullMonthlyPayment(homePrice, inputs).total, inputs)
}

export function getRentTier(rent: number | null, inputs: AffordabilityInputs): AffordabilityTier {
  return getCostTier(rent, inputs)
}

/** Tier of a ZIP for what the user is shopping for: a purchase or a rental. */
export function getEntryTier(entry: Pick<HousingDataEntry, 'medianHomeValue' | 'medianRent'>, inputs: AffordabilityInputs): AffordabilityTier {
  return inputs.tenure === 'rent'
    ? getRentTier(entry.medianRent, inputs)
    : getAffordabilityTier(entry.medianHomeValue, inputs)
}
