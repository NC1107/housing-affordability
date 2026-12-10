import type { AffordabilityInputs } from '../types'
import type { LocalCosts } from './localCosts'
import { MIN_DOWN_PCT, calculateFullMonthlyPayment, calculateMonthlyPayment } from './mortgage'

export interface BreakEvenAssumptions {
  /** Yearly rent growth in percent. */
  rentGrowthPct: number
  /** Yearly upkeep as a percent of the home's current value. */
  maintenancePct: number
  /** Agent commission, transfer tax and seller closing costs as a percent of the sale price. */
  sellingCostPct: number
  /** Yearly growth in percent of insurance and HOA dues, which do not follow the home's value. */
  otherCostGrowthPct: number
  /** Yearly return in percent the cash for the down payment and closing costs would have earned elsewhere. */
  opportunityRatePct: number
  /** Yearly appreciation in percent used where the ZIP has no figure of its own. */
  defaultAppreciationPct: number
  /** Bounds in percent on the yearly appreciation taken from the ZIP's 5-year change. */
  minAppreciationPct: number
  maxAppreciationPct: number
  horizonYears: number
}

/**
 * Rent growth: the BLS CPI for rent of primary residence (CUUR0000SEHA) went from 181.1 in January 2000 to 451.5 in
 * October 2026, 3.5 percent a year, and the data has no per-ZIP rent history, so every ZIP gets the same stated rate.
 * Maintenance: the common 1 percent of value a year rule of thumb, the low end of what homeowner guides cite.
 * Selling costs: about 5 to 5.5 percent in agent commission plus roughly 1.8 percent in seller closing costs
 * (CoreLogic ClosingCorp, via Bankrate), which lands in the usual 6 to 8 percent.
 * Other costs: general inflation of about 3 percent.
 * Opportunity rate: about the 10-year Treasury yield, a low-risk return the cash could have earned.
 * Appreciation: with no ZIP figure, 3 percent, near long-run inflation; the FHFA all-transactions national index
 * went from 167.7 in 1991 Q1 to 723.2 in 2026 Q3, 4.2 percent a year, so a ZIP figure is held between 0 and 6 percent to keep a hot or cold
 * five years from being extrapolated for fifteen.
 * Horizon: 15 years, by which a 30-year mortgage is only half repaid, so a longer answer would lean on guesses.
 */
export const DEFAULT_BREAK_EVEN: BreakEvenAssumptions = {
  rentGrowthPct: 3.5,
  maintenancePct: 1,
  sellingCostPct: 7,
  otherCostGrowthPct: 3,
  opportunityRatePct: 4,
  defaultAppreciationPct: 3,
  minAppreciationPct: 0,
  maxAppreciationPct: 6,
  horizonYears: 15,
}

/** Lenders drop mortgage insurance once the balance reaches 80 percent of the original price. */
const PMI_DROP_LTV = 0.8

export interface BreakEvenInput {
  price: number
  inputs: AffordabilityInputs
  local: (Partial<LocalCosts> & { quality?: number }) | undefined
  /** Monthly rent for a comparable home, the ZIP's median rent. */
  monthlyRent: number | null
  /** The ZIP's 5-year home value change in percent, or null where it has none. */
  appreciation5yrPct: number | null
  assumptions?: Partial<BreakEvenAssumptions>
}

export interface UsedAssumptions extends BreakEvenAssumptions {
  /** Yearly appreciation in percent actually applied. */
  appreciationPct: number
  /** True when the ZIP had no 5-year change and the default was used. */
  appreciationIsDefault: boolean
  /** True when the ZIP's 5-year change fell outside the bounds. */
  appreciationWasCapped: boolean
}

export type BreakEven =
  | { kind: 'months'; months: number; used: UsedAssumptions }
  | { kind: 'not-within-horizon'; horizonYears: number; used: UsedAssumptions }
  | { kind: 'no-rent' | 'no-price' | 'short-cash' }

export function annualAppreciation(fiveYearPct: number | null, a: BreakEvenAssumptions): { pct: number; isDefault: boolean; capped: boolean } {
  if (fiveYearPct === null || !Number.isFinite(fiveYearPct) || fiveYearPct <= -100) return { pct: a.defaultAppreciationPct, isDefault: true, capped: false }
  const annual = ((1 + fiveYearPct / 100) ** (1 / 5) - 1) * 100
  const pct = Math.min(a.maxAppreciationPct, Math.max(a.minAppreciationPct, annual))
  return { pct, isDefault: false, capped: pct !== annual }
}

function balanceAfter(loan: number, annualRatePct: number, termMonths: number, months: number): number {
  if (months >= termMonths) return 0
  const i = annualRatePct / 100 / 12
  if (i === 0) return loan * (1 - months / termMonths)
  const payment = calculateMonthlyPayment(loan, annualRatePct, termMonths / 12)
  const growth = (1 + i) ** months
  return Math.max(0, loan * growth - (payment * (growth - 1)) / i)
}

const compound = (pct: number, months: number) => (1 + pct / 100) ** (months / 12)

/**
 * First month in which selling the home leaves the buyer ahead of a renter in a comparable home.
 * The owner ends with the sale proceeds after the loan and selling costs; the renter ends with the same starting cash invested at the
 * opportunity rate, plus the monthly gap between owning and renting (or minus it when rent is higher), invested the same way.
 * Mortgage interest and property tax deductions are left out, so the answer leans slightly against buying for itemizers.
 */
export function estimateBreakEven(input: BreakEvenInput): BreakEven {
  const { price, inputs, local, monthlyRent } = input
  if (!(price > 0)) return { kind: 'no-price' }
  if (monthlyRent === null || !(monthlyRent > 0)) return { kind: 'no-rent' }
  const a: BreakEvenAssumptions = { ...DEFAULT_BREAK_EVEN, ...input.assumptions }
  const buy = calculateFullMonthlyPayment(price, inputs, local)
  if (buy.shortfall > 0) return { kind: 'short-cash' }

  const appreciation = annualAppreciation(input.appreciation5yrPct, a)
  const used: UsedAssumptions = { ...a, appreciationPct: appreciation.pct, appreciationIsDefault: appreciation.isDefault, appreciationWasCapped: appreciation.capped }
  const termMonths = inputs.loanTermYears * 12
  const upfront = buy.downPayment + buy.closingCosts
  const taxRate = (buy.tax * 12) / price
  const hasPmi = buy.pmi > 0

  // Both sides start with the same cash. The renter keeps it invested and adds whatever owning costs beyond the rent each month
  // (or draws it down when rent is higher), so the comparison is fair whichever way the monthly gap runs.
  const monthlyReturn = compound(a.opportunityRatePct, 1) - 1
  let renterPortfolio = upfront
  for (let month = 1; month <= a.horizonYears * 12; month++) {
    const yearIndex = Math.floor((month - 1) / 12)
    const rent = monthlyRent * (1 + a.rentGrowthPct / 100) ** yearIndex

    const value = price * compound(appreciation.pct, month - 1)
    const pmi = hasPmi && balanceAfter(buy.loan, inputs.interestRate, termMonths, month - 1) > price * PMI_DROP_LTV ? buy.pmi : 0
    const fixed = (buy.insurance + buy.hoa) * compound(a.otherCostGrowthPct, yearIndex * 12)
    const ownerOutflow = (month <= termMonths ? buy.principal : 0) + pmi + fixed + (value * (taxRate + a.maintenancePct / 100)) / 12
    renterPortfolio = renterPortfolio * (1 + monthlyReturn) + (ownerOutflow - rent)

    const proceeds = price * compound(appreciation.pct, month) * (1 - a.sellingCostPct / 100) - balanceAfter(buy.loan, inputs.interestRate, termMonths, month)
    if (proceeds >= renterPortfolio) {
      return { kind: 'months', months: month, used }
    }
  }
  return { kind: 'not-within-horizon', horizonYears: a.horizonYears, used }
}

/** Months under two years, where a year of rounding would hide most of the answer; whole years above, rounded up so the time is never understated. */
export function formatBreakEvenSpan(months: number): string {
  if (months < 24) return `${months} ${months === 1 ? 'month' : 'months'}`
  return `${Math.ceil(months / 12)} years`
}

/** One short line; a dash stands in when the inputs for an estimate are missing, and the tip says which. */
export function breakEvenLine(result: BreakEven): string {
  switch (result.kind) {
    case 'months':
      return `Buying beats renting after about ${formatBreakEvenSpan(result.months)}`
    case 'not-within-horizon':
      return `Renting stays cheaper for ${result.horizonYears}+ years`
    default:
      return 'Buying vs renting: -'
  }
}

export function breakEvenMissingReason(kind: 'no-rent' | 'no-price' | 'short-cash'): string {
  switch (kind) {
    case 'no-rent':
      return 'This area has no median rent to compare with.'
    case 'no-price':
      return 'This area has no median home value to compare with.'
    case 'short-cash':
      return `Your cash does not yet cover closing costs and a ${MIN_DOWN_PCT}% down payment.`
  }
}
