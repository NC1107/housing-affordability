import type { AffordabilityInputs } from '../types'
import type { HousingRecord, LocalCostTables } from '../shared/dataContract'
import { getHousingBudget } from './budget'
import { DEFAULT_AFFORDABILITY } from './defaults'
import { resolveLocalCosts, type LocalCosts } from './localCosts'
import { median } from './metro'
import { percentile } from './metroInsights'
import { calculateComfortablePrice, calculateFullMonthlyPayment, getAffordabilityTier } from './mortgage'

const EXAMPLE_INCOME = 75_000
const EXAMPLE_DEBTS = 500
const EXAMPLE_RATE_STEP = 1

export interface StateExtreme {
  state: string
  value: number
}

export interface GuideFigures {
  /** ZIPs with a home value or a rent. */
  zipCount: number
  /** ZIPs with a home value, the count the map's headline and coverage tile use. */
  zipsWithValue: number
  medianHomeValue: number
  medianRent: number
  example: {
    income: number
    takeHomeMonthly: number
    comfortableMonthly: number
    lenderMaxMonthly: number
    lenderMaxWithDebts: number
    debts: number
    rate: number
    /** Tax rate and insurance of the example earner's state, which the example prices use. */
    local: LocalCosts
    comfortablePrice: number
    comfortablePriceAtHigherRate: number
    higherRate: number
    cashForMedianHome: number
    downPct: number
    closingCostPct: number
    shareAffordable: number
    shareStretch: number
    shareOverBudget: number
  }
  tax: { countyP10: number; countyP90: number; lowestState: StateExtreme; highestState: StateExtreme; national: number }
  insurance: { lowest: StateExtreme; highest: StateExtreme; national: number }
  rentVsBuy: { ownMonthly: number; ratio: number; zipsOwningCostsNoMore: number; zipsCompared: number }
}

function extremes(table: Record<string, number>): { lowest: StateExtreme; highest: StateExtreme } {
  const entries = Object.entries(table).sort((a, b) => a[1] - b[1])
  const [lowState, lowValue] = entries[0]
  const [highState, highValue] = entries[entries.length - 1]
  return { lowest: { state: lowState, value: lowValue }, highest: { state: highState, value: highValue } }
}

const EXAMPLE_STATE = 'TX'

const exampleInputs = (patch: Partial<AffordabilityInputs>): AffordabilityInputs => ({
  ...DEFAULT_AFFORDABILITY,
  annualIncome: EXAMPLE_INCOME,
  residenceState: EXAMPLE_STATE,
  ...patch,
})

/** Figures quoted in the home page guide, so every number there comes from the shipped data and the app's own math. */
export function computeGuideFigures(records: readonly HousingRecord[], tables: LocalCostTables): GuideFigures {
  const priced = records.filter((record) => record.medianHomeValue !== null)
  const medianHomeValue = median(priced.map((record) => record.medianHomeValue as number)) ?? 0
  const medianRent = median(records.flatMap((record) => (record.medianRent === null ? [] : [record.medianRent]))) ?? 0
  const national: LocalCosts = { propertyTaxRate: tables.nationalTaxRate, annualInsurance: tables.nationalInsurance }
  const costsOf = (record: HousingRecord): LocalCosts => resolveLocalCosts(record, tables)

  const base = exampleInputs({})
  const exampleLocal = resolveLocalCosts({ state: EXAMPLE_STATE }, tables)
  const budget = getHousingBudget(base)
  if (!budget) throw new Error('Guide example income produced no budget')
  const withDebts = exampleInputs({ monthlyDebts: EXAMPLE_DEBTS })
  const higherRate = base.interestRate + EXAMPLE_RATE_STEP

  const tiers = priced.map((record) => getAffordabilityTier(record.medianHomeValue, base, costsOf(record)))
  const share = (tier: string) => tiers.filter((t) => t === tier).length / tiers.length

  const rates = priced.map((record) => costsOf(record).propertyTaxRate).sort((a, b) => a - b)
  const taxExtremes = extremes(tables.stateTaxRate)
  const insuranceExtremes = extremes(tables.stateInsurance)

  const ownInputs = exampleInputs({})
  const both = priced.filter((record) => record.medianRent !== null && record.medianRent > 0)
  const comparison = both.map((record) => calculateFullMonthlyPayment(record.medianHomeValue as number, ownInputs, costsOf(record)).total <= (record.medianRent as number))
  const ownMonthly = calculateFullMonthlyPayment(medianHomeValue, ownInputs, national).total

  return {
    zipCount: records.filter((record) => record.medianHomeValue !== null || record.medianRent !== null).length,
    zipsWithValue: records.filter((record) => record.medianHomeValue !== null).length,
    medianHomeValue,
    medianRent,
    example: {
      income: EXAMPLE_INCOME,
      takeHomeMonthly: budget.takeHome.takeHomeMonthly,
      comfortableMonthly: budget.comfortableMonthly,
      lenderMaxMonthly: budget.lenderMaxMonthly,
      lenderMaxWithDebts: getHousingBudget(withDebts)?.lenderMaxMonthly ?? 0,
      debts: EXAMPLE_DEBTS,
      rate: base.interestRate,
      local: exampleLocal,
      comfortablePrice: calculateComfortablePrice(base, exampleLocal),
      comfortablePriceAtHigherRate: calculateComfortablePrice({ ...base, interestRate: higherRate }, exampleLocal),
      higherRate,
      cashForMedianHome: medianHomeValue * ((ownInputs.assumedDownPct + ownInputs.closingCostPct) / 100),
      downPct: ownInputs.assumedDownPct,
      closingCostPct: ownInputs.closingCostPct,
      shareAffordable: share('affordable'),
      shareStretch: share('stretch'),
      shareOverBudget: share('unaffordable'),
    },
    tax: {
      countyP10: percentile(rates, 0.1),
      countyP90: percentile(rates, 0.9),
      lowestState: taxExtremes.lowest,
      highestState: taxExtremes.highest,
      national: tables.nationalTaxRate,
    },
    insurance: { lowest: insuranceExtremes.lowest, highest: insuranceExtremes.highest, national: tables.nationalInsurance },
    rentVsBuy: {
      ownMonthly,
      ratio: medianRent > 0 ? ownMonthly / medianRent : 0,
      zipsOwningCostsNoMore: comparison.filter(Boolean).length,
      zipsCompared: comparison.length,
    },
  }
}

