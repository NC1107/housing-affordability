import type { FilingStatus, StateCode } from './tax'
import type { CommuteMeta, CommuteShard, DataMeta, DataSource, HpiLevel } from '../shared/dataContract'
import type { AreaStats } from '../shared/housingStats'

export type { CommuteMeta, CommuteShard, DataMeta, DataSource, HpiLevel }

export interface WorkLocation {
  zip: string
  lat: number
  lon: number
  state: string | null
  name?: string
}

export interface HousingDataEntry {
  zip: string
  name?: string
  state?: string
  lat: number
  lon: number
  medianHomeValue: number | null
  medianRent: number | null
  medianHouseholdIncome?: number | null
  appreciation5yr?: number | null  // 5-year home value appreciation percentage
  hpiLevel?: HpiLevel  // finest FHFA HPI geography used to bring medianHomeValue forward; absent means unadjusted
  /** Local effective property tax rate in percent, resolved from the county or state. */
  propertyTaxRate?: number
  /** Typical annual homeowners premium for the ZIP's state, in dollars. */
  annualInsurance?: number
  /** QUALITY bits from the data contract. */
  quality?: number
  /** Id of the local income tax rule the ZIP falls under; pass it as AffordabilityInputs.residenceLocalTax when this is the home ZIP. */
  localTax?: string
}

export interface HousingStats extends AreaStats {
  meta?: DataMeta
}

/** The fields tier counts and the state ranking read, so they work on ZIPs from the national tier file as well as full entries. */
export type TierEntry = Pick<
  HousingDataEntry,
  'zip' | 'name' | 'state' | 'medianHomeValue' | 'medianRent' | 'propertyTaxRate' | 'annualInsurance' | 'quality'
>

/** A ZIP in the search index: enough to list it and to find which state file holds the rest. */
export type SearchEntry = Pick<HousingDataEntry, 'zip' | 'name' | 'state'>

export type Tenure = 'buy' | 'rent'

export interface AffordabilityInputs {
  annualIncome: number | null
  filingStatus: FilingStatus
  /** State whose income tax applies. Null means no state tax is included. */
  residenceState: StateCode | null
  /** Local income tax id of the home ZIP (a ZIP record's localTax); null when the home ZIP is unknown or has none. */
  residenceLocalTax: string | null
  tenure: Tenure
  comfortPct: number       // default 30 (% of take-home pay spent on housing)
  /** Cash on hand for down payment plus closing costs, in dollars. Null means not entered. */
  cashForDownPayment: number | null
  /** Down payment share assumed only while no cash is entered. */
  assumedDownPct: number   // default 20
  closingCostPct: number   // default 3 (% of price)
  interestRate: number     // e.g. 6.5
  loanTermYears: 15 | 30  // default 30
  // Advanced (optional overrides)
  /** Null uses the local county or state rate. */
  propertyTaxRate: number | null
  /** Null uses the state average premium. */
  annualInsurance: number | null
  monthlyDebts: number     // default 0 ($) - car, student loans, credit cards
  hoaMonthly: number       // default 0 ($)
  /** Housing-only DTI limit on gross income; null leaves the front-end limit off. */
  frontDtiPct: number | null
  backDtiPct: number       // default 43 (%)
  /** Current monthly rent, for the rent versus buy comparison. */
  currentRent: number | null
  // Monthly spending (groceries, utilities, gas, etc.)
  monthlySpending: number  // default 0 ($)
  includeSpending: boolean // default false - whether to factor spending into affordability
  // Manual max price override
  manualMaxPrice: number | null      // User-set max price (null = use calculated)
}

export type AffordabilityTier = 'affordable' | 'stretch' | 'unaffordable' | 'unknown'

export interface StateAffordability {
  state: string           // "NY"
  stateName: string       // "New York"
  /** ZIPs with a value for the chosen tenure; the tier counts add up to this. */
  totalZips: number
  affordableCount: number
  stretchCount: number
  unaffordableCount: number
  pctAffordable: number   // 0-100
  medianHomeValue: number | null
  medianRent: number | null
}

export type ZipTier = 'affordable' | 'stretch' | 'unaffordable'

export interface ZipMarker {
  lat: number
  lon: number
  zip: string
  tier: ZipTier
}

export interface FocusZip {
  lat: number
  lon: number
  zip: string
  _t?: number
}
