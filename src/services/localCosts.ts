import type { LocalCostTables } from '../shared/dataContract'
import type { AffordabilityInputs } from '../types'

/** Property tax rate (percent) and annual homeowners premium (dollars) for one place. */
export interface LocalCosts {
  propertyTaxRate: number
  annualInsurance: number
}

/** Used only when the shipped data has no local cost tables. */
export const FALLBACK_LOCAL_COSTS: LocalCosts = { propertyTaxRate: 0.94, annualInsurance: 1737 }

interface Locatable {
  state?: string
  propertyTaxRate?: number
}

/** County rate when the ZIP has one, else the state's, else the national figure. */
export function resolveLocalCosts(place: Locatable, tables: LocalCostTables | undefined): LocalCosts {
  if (!tables) return FALLBACK_LOCAL_COSTS
  const state = place.state
  return {
    propertyTaxRate: place.propertyTaxRate ?? (state ? tables.stateTaxRate[state] : undefined) ?? tables.nationalTaxRate,
    annualInsurance: (state ? tables.stateInsurance[state] : undefined) ?? tables.nationalInsurance,
  }
}

/** The figures a payment uses: the visitor's own overrides first, then the local ones. */
export function effectiveCosts(inputs: Pick<AffordabilityInputs, 'propertyTaxRate' | 'annualInsurance'>, local?: Partial<LocalCosts>): LocalCosts {
  return {
    propertyTaxRate: inputs.propertyTaxRate ?? local?.propertyTaxRate ?? FALLBACK_LOCAL_COSTS.propertyTaxRate,
    annualInsurance: inputs.annualInsurance ?? local?.annualInsurance ?? FALLBACK_LOCAL_COSTS.annualInsurance,
  }
}

/** Entries that carry their resolved local figures, so payments never need the tables again. */
export function withLocalCosts<T extends Locatable>(records: readonly T[], tables: LocalCostTables | undefined): Array<T & LocalCosts> {
  return records.map((record) => ({ ...record, ...resolveLocalCosts(record, tables) }))
}
