import type { AffordabilityInputs, AffordabilityTier } from '../types'
import { getHousingBudget } from './budget'

export const MINIMUM_MONTHLY_CUSHION = 500
const AFFORDABLE_CUSHION_PCT = 0.15
const STRETCH_CUSHION_PCT = 0.25

/**
 * Tier boundaries on a monthly housing cost.
 * - affordable: cost <= affordableMax
 * - stretch: stretchMin < cost <= stretchMax
 * - unaffordable: everything else
 */
export interface CostBands {
  affordableMax: number
  stretchMin: number
  stretchMax: number
}

/**
 * Comfortable and lender limits, lowered when includeSpending is on so that the cash left from
 * take-home pay after housing, debts and spending keeps a 15% cushion for affordable, 25% for
 * stretch, and at least $500.
 */
export function getCostBands(inputs: AffordabilityInputs): CostBands | null {
  const budget = getHousingBudget(inputs)
  if (!budget) return null
  const comfortable = budget.comfortableMonthly
  const lender = budget.lenderMaxMonthly
  if (!inputs.includeSpending || inputs.monthlySpending <= 0) {
    return { affordableMax: comfortable, stretchMin: comfortable, stretchMax: lender }
  }
  const takeHome = budget.takeHome.takeHomeMonthly
  const free = takeHome - inputs.monthlyDebts - inputs.monthlySpending
  return {
    affordableMax: Math.min(comfortable, free - Math.max(MINIMUM_MONTHLY_CUSHION, AFFORDABLE_CUSHION_PCT * takeHome)),
    stretchMin: comfortable,
    stretchMax: Math.min(lender, free - Math.max(MINIMUM_MONTHLY_CUSHION, STRETCH_CUSHION_PCT * takeHome)),
  }
}

export function tierForCost(cost: number, bands: CostBands): AffordabilityTier {
  if (cost <= bands.affordableMax) return 'affordable'
  if (cost > bands.stretchMin && cost <= bands.stretchMax) return 'stretch'
  return 'unaffordable'
}
