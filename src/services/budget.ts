import type { AffordabilityInputs } from '../types'
import { describeLocalIncomeTax, describeLocalIncomeTaxNote, estimateTakeHome, hasLocalIncomeTax, type TakeHomeEstimate } from './tax'

/** Used when no state is known, so only federal tax and FICA are applied. */
const NO_INCOME_TAX_STATE = 'TX'

export interface HousingBudget {
  grossMonthly: number
  takeHome: TakeHomeEstimate
  stateTaxIncluded: boolean
  /**
   * What the take-home says about local income tax: the sentence for the home ZIP's locality when it has
   * one, the state's general note when the home ZIP is unknown, or null where no local tax is known.
   */
  localTaxNote: string | null
  /** Highest monthly housing cost a lender would underwrite, from gross income and DTI limits. */
  lenderMaxMonthly: number
  /** Housing cost at comfortPct of take-home pay, never above the lender maximum. */
  comfortableMonthly: number
}

const cache = new WeakMap<AffordabilityInputs, HousingBudget | null>()

export function lenderMaxMonthlyHousing(grossMonthly: number, inputs: AffordabilityInputs): number {
  const back = grossMonthly * (inputs.backDtiPct / 100) - inputs.monthlyDebts
  const front = inputs.frontDtiPct === null ? Infinity : grossMonthly * (inputs.frontDtiPct / 100)
  return Math.max(0, Math.min(front, back))
}

export interface DebtImpact {
  /** Whether monthly debts change the lender maximum. */
  changesResult: boolean
  /** Plain-words reason shown next to the lender maximum. */
  reason: string
}

/** Explains whether debts matter, since the housing-only limit can hide them. */
export function describeDebtImpact(inputs: AffordabilityInputs): DebtImpact | null {
  const budget = getHousingBudget(inputs)
  if (!budget) return null
  if (inputs.monthlyDebts <= 0) {
    return { changesResult: false, reason: 'You entered no monthly debts. Car, student loan and card payments lower the lender maximum.' }
  }
  const withoutDebts = lenderMaxMonthlyHousing(budget.grossMonthly, { ...inputs, monthlyDebts: 0 })
  if (withoutDebts === budget.lenderMaxMonthly) {
    return { changesResult: false, reason: 'Your debts do not change this: the housing-only limit is lower than the limit that counts debts, so it sets the maximum.' }
  }
  return { changesResult: true, reason: 'Your debts are subtracted from the share of income a lender allows, which lowers the maximum. The comfortable budget is a share of take-home pay and does not subtract them.' }
}

function describeLocalTax(inputs: AffordabilityInputs, gross: number): string | null {
  if (!inputs.residenceState) return null
  const id = inputs.residenceLocalTax
  if (id && hasLocalIncomeTax(id)) return describeLocalIncomeTax(id, gross, gross, inputs.filingStatus)
  return describeLocalIncomeTaxNote(inputs.residenceState)
}

function computeBudget(inputs: AffordabilityInputs): HousingBudget | null {
  if (inputs.annualIncome === null || inputs.annualIncome <= 0) return null
  const grossMonthly = inputs.annualIncome / 12
  const takeHome = estimateTakeHome({
    grossIncome: inputs.annualIncome,
    filingStatus: inputs.filingStatus,
    state: inputs.residenceState ?? NO_INCOME_TAX_STATE,
    localTaxId: inputs.residenceState ? inputs.residenceLocalTax : null,
  })
  const lenderMaxMonthly = lenderMaxMonthlyHousing(grossMonthly, inputs)
  const comfortableMonthly = Math.min(lenderMaxMonthly, takeHome.takeHomeMonthly * (inputs.comfortPct / 100))
  return {
    grossMonthly,
    takeHome,
    stateTaxIncluded: inputs.residenceState !== null,
    localTaxNote: describeLocalTax(inputs, inputs.annualIncome),
    lenderMaxMonthly,
    comfortableMonthly,
  }
}

/** Memoized per inputs object, so scoring thousands of ZIPs estimates taxes once. */
export function getHousingBudget(inputs: AffordabilityInputs): HousingBudget | null {
  if (!cache.has(inputs)) cache.set(inputs, computeBudget(inputs))
  return cache.get(inputs) ?? null
}
