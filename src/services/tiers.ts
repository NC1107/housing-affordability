import type { AffordabilityInputs, AffordabilityTier, HousingDataEntry, StateAffordability } from '../types'
import { getCostBands, tierForCost, type CostBands } from './costBands'
import { calculateFullMonthlyPayment } from './mortgage'
import { stateName } from '../utils/stateNames'

export interface TierCounts {
  /** Every ZIP in scope. */
  total: number
  /** ZIPs with a value for the chosen tenure; only these get a tier. */
  withData: number
  affordable: number
  stretch: number
  unaffordable: number
}

export interface TierResult {
  tierByZip: Map<string, AffordabilityTier>
  counts: TierCounts
}

type EntryValues = Pick<HousingDataEntry, 'medianHomeValue' | 'medianRent'>

/** Monthly cost of a purchase is linear in price, so cost limits invert to price limits exactly. */
function priceBands(bands: CostBands, inputs: AffordabilityInputs): CostBands {
  const fixed = calculateFullMonthlyPayment(0, inputs).total
  const perDollar = calculateFullMonthlyPayment(1, inputs).total - fixed
  const toPrice = (monthly: number) => (monthly - fixed) / perDollar
  return {
    affordableMax: toPrice(bands.affordableMax),
    stretchMin: toPrice(bands.stretchMin),
    stretchMax: toPrice(bands.stretchMax),
  }
}

/** Scores a ZIP by comparing its value with precomputed limits, with no per-ZIP amortization. */
export function createTierClassifier(inputs: AffordabilityInputs): (entry: EntryValues) => AffordabilityTier {
  const costBands = getCostBands(inputs)
  if (!costBands) return () => 'unknown'
  if (inputs.tenure === 'rent') {
    return (entry) => (entry.medianRent === null ? 'unknown' : tierForCost(entry.medianRent, costBands))
  }
  const bands = priceBands(costBands, inputs)
  return (entry) => (entry.medianHomeValue === null ? 'unknown' : tierForCost(entry.medianHomeValue, bands))
}

export function classifyEntries(entries: readonly HousingDataEntry[], inputs: AffordabilityInputs): TierResult {
  const classify = createTierClassifier(inputs)
  const tierByZip = new Map<string, AffordabilityTier>()
  const counts: TierCounts = { total: entries.length, withData: 0, affordable: 0, stretch: 0, unaffordable: 0 }
  for (const entry of entries) {
    const tier = classify(entry)
    tierByZip.set(entry.zip, tier)
    if (tier === 'unknown') continue
    counts.withData++
    counts[tier]++
  }
  return { tierByZip, counts }
}

export function groupByState(entries: readonly HousingDataEntry[]): Map<string, HousingDataEntry[]> {
  const byState = new Map<string, HousingDataEntry[]>()
  for (const entry of entries) {
    if (!entry.state) continue
    const group = byState.get(entry.state)
    if (group) group.push(entry)
    else byState.set(entry.state, [entry])
  }
  return byState
}

function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** One row per state, most affordable first, built from tiers that were already computed. */
export function summarizeStates(
  byState: ReadonlyMap<string, readonly HousingDataEntry[]>,
  tierByZip: ReadonlyMap<string, AffordabilityTier>,
): StateAffordability[] {
  const states: StateAffordability[] = []
  for (const [code, entries] of byState) {
    let affordable = 0
    let stretch = 0
    let unaffordable = 0
    const homeValues: number[] = []
    const rents: number[] = []
    for (const entry of entries) {
      const tier = tierByZip.get(entry.zip)
      if (tier === 'affordable') affordable++
      else if (tier === 'stretch') stretch++
      else if (tier === 'unaffordable') unaffordable++
      if (tier === undefined || tier === 'unknown') continue
      if (entry.medianHomeValue !== null) homeValues.push(entry.medianHomeValue)
      if (entry.medianRent !== null) rents.push(entry.medianRent)
    }
    const withData = affordable + stretch + unaffordable
    if (withData === 0) continue
    states.push({
      state: code,
      stateName: stateName(code),
      totalZips: withData,
      affordableCount: affordable,
      stretchCount: stretch,
      unaffordableCount: unaffordable,
      pctAffordable: Math.round(((affordable + stretch) / withData) * 100),
      medianHomeValue: median(homeValues),
      medianRent: median(rents),
    })
  }
  return states.sort((a, b) => b.pctAffordable - a.pctAffordable || a.state.localeCompare(b.state))
}
