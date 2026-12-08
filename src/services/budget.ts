import type { AffordabilityInputs } from '../types'
import { estimateTakeHome, type TakeHomeEstimate } from './tax'

/** Used when no state is known, so only federal tax and FICA are applied. */
const NO_INCOME_TAX_STATE = 'TX'

export interface HousingBudget {
  grossMonthly: number
  takeHome: TakeHomeEstimate
  stateTaxIncluded: boolean
  /** Highest monthly housing cost a lender would underwrite, from gross income and DTI limits. */
  lenderMaxMonthly: number
  /** Housing cost at comfortPct of take-home pay, never above the lender maximum. */
  comfortableMonthly: number
}

const cache = new WeakMap<AffordabilityInputs, HousingBudget | null>()

export function lenderMaxMonthlyHousing(grossMonthly: number, inputs: AffordabilityInputs): number {
  const front = grossMonthly * (inputs.frontDtiPct / 100)
  const back = grossMonthly * (inputs.backDtiPct / 100) - inputs.monthlyDebts
  return Math.max(0, Math.min(front, back))
}

function computeBudget(inputs: AffordabilityInputs): HousingBudget | null {
  if (inputs.annualIncome === null || inputs.annualIncome <= 0) return null
  const grossMonthly = inputs.annualIncome / 12
  const takeHome = estimateTakeHome({
    grossIncome: inputs.annualIncome,
    filingStatus: inputs.filingStatus,
    state: inputs.residenceState ?? NO_INCOME_TAX_STATE,
  })
  const lenderMaxMonthly = lenderMaxMonthlyHousing(grossMonthly, inputs)
  const comfortableMonthly = Math.min(lenderMaxMonthly, takeHome.takeHomeMonthly * (inputs.comfortPct / 100))
  return {
    grossMonthly,
    takeHome,
    stateTaxIncluded: inputs.residenceState !== null,
    lenderMaxMonthly,
    comfortableMonthly,
  }
}

/** Memoized per inputs object, so scoring thousands of ZIPs estimates taxes once. */
export function getHousingBudget(inputs: AffordabilityInputs): HousingBudget | null {
  if (!cache.has(inputs)) cache.set(inputs, computeBudget(inputs))
  return cache.get(inputs) ?? null
}
