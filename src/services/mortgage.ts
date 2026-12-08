import type { AffordabilityInputs, AffordabilityTier, HousingDataEntry } from '../types'
import { getHousingBudget } from './budget'
import { getCostBands, tierForCost } from './costBands'
import { isTopCoded } from '../shared/dataContract'
import { effectiveCosts, type LocalCosts } from './localCosts'

const PMI_RATE = 0.007
const NO_PMI_DOWN_PCT = 20

/** Search ceiling for the price solver; a large cash balance or a low rate can lift a price well past ten times income. */
const MAX_PRICE_TO_INCOME = 40

/** Smallest down payment a conventional lender accepts. */
export const MIN_DOWN_PCT = 3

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

export interface Financing {
  downPayment: number
  closingCosts: number
  loan: number
  /** Down payment as a share of the price, derived from the cash entered. */
  downPct: number
  /** Down payment plus closing costs. */
  cashNeeded: number
  /** Cash still missing for the smallest allowed down payment plus closing costs; zero when the price is within reach. */
  shortfall: number
}

/**
 * With cash entered, every dollar beyond closing costs goes into the down payment, so the percent
 * follows from the cash and the price. Without cash, a fixed assumed percent is used and nothing caps the price.
 */
export function financePurchase(price: number, inputs: AffordabilityInputs): Financing {
  const closingCosts = price * (inputs.closingCostPct / 100)
  if (inputs.cashForDownPayment === null) {
    const downPayment = price * (inputs.assumedDownPct / 100)
    return { downPayment, closingCosts, loan: price - downPayment, downPct: inputs.assumedDownPct, cashNeeded: downPayment + closingCosts, shortfall: 0 }
  }
  const cash = inputs.cashForDownPayment
  const downPayment = Math.min(price, Math.max(0, cash - closingCosts))
  return {
    downPayment,
    closingCosts,
    loan: price - downPayment,
    downPct: price > 0 ? (downPayment / price) * 100 : 100,
    cashNeeded: downPayment + closingCosts,
    shortfall: Math.max(0, closingCosts + price * (MIN_DOWN_PCT / 100) - cash),
  }
}

/** Highest price whose closing costs and minimum down payment fit in the cash entered. */
export function maxPriceForCash(inputs: AffordabilityInputs): number {
  if (inputs.cashForDownPayment === null) return Infinity
  return Math.max(0, inputs.cashForDownPayment) / ((inputs.closingCostPct + MIN_DOWN_PCT) / 100)
}

export interface PaymentBreakdown extends Financing {
  total: number
  principal: number
  tax: number
  insurance: number
  pmi: number
  hoa: number
}

/**
 * Full monthly housing cost: P&I + property tax + insurance + PMI + HOA.
 * Tax and insurance are the visitor's overrides, else the given local figures.
 */
export function calculateFullMonthlyPayment(
  homePrice: number,
  inputs: AffordabilityInputs,
  local?: Partial<LocalCosts>,
): PaymentBreakdown {
  const financing = financePurchase(homePrice, inputs)
  const costs = effectiveCosts(inputs, local)
  const principal = calculateMonthlyPayment(financing.loan, inputs.interestRate, inputs.loanTermYears)
  const tax = (homePrice * costs.propertyTaxRate) / 100 / 12
  const insurance = costs.annualInsurance / 12
  const pmi = financing.downPct < NO_PMI_DOWN_PCT ? (financing.loan * PMI_RATE) / 12 : 0
  const hoa = inputs.hoaMonthly

  return { ...financing, total: principal + tax + insurance + pmi + hoa, principal, tax, insurance, pmi, hoa }
}

/** Largest price, up to the cap, whose full monthly cost stays within the monthly budget. */
function priceForMonthlyBudget(monthlyBudget: number, inputs: AffordabilityInputs, local: Partial<LocalCosts> | undefined, cap: number): number {
  if (monthlyBudget <= 0) return 0
  let low = 0
  let high = Math.min(cap, (inputs.annualIncome ?? 0) * MAX_PRICE_TO_INCOME)
  if (calculateFullMonthlyPayment(high, inputs, local).total <= monthlyBudget) return Math.round(high)
  for (let i = 0; i < 50; i++) {
    const mid = (low + high) / 2
    if (calculateFullMonthlyPayment(mid, inputs, local).total < monthlyBudget) low = mid
    else high = mid
  }
  return Math.round((low + high) / 2)
}

export interface PriceLimits {
  /** Price at the comfortable share of take-home pay. */
  comfortable: number
  /** Price at the lender's debt-to-income limit. */
  lender: number
  /** Highest price tiered affordable, which spending cushions can push below the comfortable price. */
  affordableMax: number
  /** Highest price tiered stretch. */
  stretchMax: number
  /** Highest price the cash entered can close, or Infinity without cash. */
  cashCap: number
  /** True when cash, not income, is what holds the lender price down. */
  cashLimited: boolean
}

const limitsCache = new WeakMap<AffordabilityInputs, Map<string, PriceLimits | null>>()

/** Price limits for one place's tax and insurance, memoized so scoring thousands of ZIPs solves each distinct pair once. */
export function getPriceLimits(inputs: AffordabilityInputs, local?: Partial<LocalCosts>): PriceLimits | null {
  const costs = effectiveCosts(inputs, local)
  const key = `${costs.propertyTaxRate}|${costs.annualInsurance}`
  let byCosts = limitsCache.get(inputs)
  if (!byCosts) limitsCache.set(inputs, (byCosts = new Map()))
  if (!byCosts.has(key)) byCosts.set(key, computeLimits(inputs, costs))
  return byCosts.get(key) ?? null
}

function computeLimits(inputs: AffordabilityInputs, costs: LocalCosts): PriceLimits | null {
  const budget = getHousingBudget(inputs)
  const bands = getCostBands(inputs)
  if (!budget || !bands) return null
  const cashCap = maxPriceForCash(inputs)
  const solve = (monthly: number) => priceForMonthlyBudget(monthly, inputs, costs, cashCap)
  const comfortable = solve(budget.comfortableMonthly)
  const lender = solve(budget.lenderMaxMonthly)
  const spendingBinds = bands.affordableMax !== budget.comfortableMonthly || bands.stretchMax !== budget.lenderMaxMonthly
  const uncapped = priceForMonthlyBudget(budget.lenderMaxMonthly, inputs, costs, Infinity)
  return {
    comfortable,
    lender,
    affordableMax: spendingBinds ? solve(bands.affordableMax) : comfortable,
    stretchMax: spendingBinds ? solve(bands.stretchMax) : lender,
    cashCap,
    cashLimited: Number.isFinite(cashCap) && uncapped > cashCap,
  }
}

/**
 * Lender maximum price: housing cost is capped by the DTI limits on gross income, and the
 * price by the cash needed for the down payment and closing costs.
 */
export function calculateMaxHomePrice(inputs: AffordabilityInputs, local?: Partial<LocalCosts>): number {
  return getPriceLimits(inputs, local)?.lender ?? 0
}

/** Price whose full monthly cost is the comfortable share of take-home pay. */
export function calculateComfortablePrice(inputs: AffordabilityInputs, local?: Partial<LocalCosts>): number {
  return getPriceLimits(inputs, local)?.comfortable ?? 0
}

/**
 * Get the effective max home price - either user-set manual price or the lender maximum.
 */
export function getEffectiveMaxPrice(inputs: AffordabilityInputs, local?: Partial<LocalCosts>): number | null {
  if (inputs.manualMaxPrice !== null && inputs.manualMaxPrice > 0) {
    return inputs.manualMaxPrice
  }
  if (!inputs.annualIncome || inputs.annualIncome <= 0) return null
  return calculateMaxHomePrice(inputs, local)
}

/** Highest monthly rent at the lender-style limit and at the comfortable share of take-home. */
export function getRentBudgets(inputs: AffordabilityInputs): { lenderMax: number; comfortable: number } | null {
  const budget = getHousingBudget(inputs)
  return budget ? { lenderMax: budget.lenderMaxMonthly, comfortable: budget.comfortableMonthly } : null
}

/**
 * Tier for a monthly rent.
 * - affordable: within the comfortable budget (comfortPct of take-home pay)
 * - stretch: above comfortable but within the lender maximum (DTI limits on gross income)
 * - unaffordable: above the lender maximum
 *
 * When includeSpending is on, the cash left from take-home pay after housing, debts and
 * spending can lower the tier; see getCostBands.
 */
export function getCostTier(monthlyCost: number | null, inputs: AffordabilityInputs): AffordabilityTier {
  const bands = getCostBands(inputs)
  if (monthlyCost === null || !bands) return 'unknown'
  return tierForCost(monthlyCost, bands)
}

/** Tier of a purchase price: within the comfortable price, within the lender price, or beyond what the cash or income allows. */
export function tierForPrice(price: number, limits: PriceLimits): AffordabilityTier {
  if (price <= limits.affordableMax) return 'affordable'
  if (price <= limits.stretchMax) return 'stretch'
  return 'unaffordable'
}

/** Local costs plus the data quality bits of the ZIP, so a top-coded price is not scored as if it were exact. */
export type TierLocal = Partial<LocalCosts> & { quality?: number }

/**
 * A top-coded price ("$2,000,000+") is only a floor, so the true price may be higher: it is never
 * tiered affordable or stretch, however well the floor fits the budget.
 */
export function getAffordabilityTier(homePrice: number | null, inputs: AffordabilityInputs, local?: TierLocal): AffordabilityTier {
  if (homePrice === null) return 'unknown'
  const limits = getPriceLimits(inputs, local)
  if (!limits) return 'unknown'
  return isTopCoded(local?.quality, 'value') ? 'unaffordable' : tierForPrice(homePrice, limits)
}

export function getRentTier(rent: number | null, inputs: AffordabilityInputs): AffordabilityTier {
  return getCostTier(rent, inputs)
}

/** Tier of a ZIP for what the user is shopping for: a purchase or a rental. */
export function getEntryTier(entry: Pick<HousingDataEntry, 'medianHomeValue' | 'medianRent' | 'quality'> & Partial<LocalCosts>, inputs: AffordabilityInputs): AffordabilityTier {
  return inputs.tenure === 'rent'
    ? getRentTier(entry.medianRent, inputs)
    : getAffordabilityTier(entry.medianHomeValue, inputs, entry)
}
