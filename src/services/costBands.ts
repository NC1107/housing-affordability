import type { AffordabilityInputs, AffordabilityTier } from '../types'
import { getHousingBudget } from './budget'

export const MINIMUM_MONTHLY_CUSHION = 500
const AFFORDABLE_CUSHION_PCT = 0.25
const STRETCH_CUSHION_PCT = 0.15

/**
 * Tier boundaries on a monthly housing cost.
 * - affordable: cost <= affordableMax
 * - stretch: affordableMax < cost <= stretchMax
 * - unaffordable: everything else
 */
export interface CostBands {
  affordableMax: number
  stretchMax: number
}

/**
 * Comfortable and lender limits, lowered when includeSpending is on so that the cash left from
 * take-home pay after housing, debts and spending keeps a 25% cushion for affordable and a
 * smaller 15% one for stretch, and at least $500 either way.
 */
export function getCostBands(inputs: AffordabilityInputs): CostBands | null {
  const budget = getHousingBudget(inputs)
  if (!budget) return null
  const comfortable = budget.comfortableMonthly
  const lender = budget.lenderMaxMonthly
  if (!inputs.includeSpending || inputs.monthlySpending <= 0) {
    return { affordableMax: comfortable, stretchMax: lender }
  }
  const takeHome = budget.takeHome.takeHomeMonthly
  const free = takeHome - inputs.monthlyDebts - inputs.monthlySpending
  const keeping = (pct: number) => free - Math.max(MINIMUM_MONTHLY_CUSHION, pct * takeHome)
  return {
    affordableMax: Math.min(comfortable, keeping(AFFORDABLE_CUSHION_PCT)),
    stretchMax: Math.min(lender, keeping(STRETCH_CUSHION_PCT)),
  }
}

export function tierForCost(cost: number, bands: CostBands): AffordabilityTier {
  if (cost <= bands.affordableMax) return 'affordable'
  if (cost <= bands.stretchMax) return 'stretch'
  return 'unaffordable'
}
