import type { FilingStatus, StateCode } from '../services/tax'

export interface WorkLocation {
  zip: string
  lat: number
  lon: number
  state: string | null
  name?: string
}

export type HpiLevel = 'zip5' | 'zip3' | 'county' | 'cbsa' | 'state'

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
  fmr?: {
    br0: number | null
    br1: number | null
    br2: number | null
    br3: number | null
    br4: number | null
  }
}

export interface DataSource {
  name: string
  url: string
  license: string
}

export interface DataMeta {
  acsVintage: number | null  // last year of the ACS 5-year window, e.g. 2024 for 2020-2024
  acsMidpointYear?: number | null
  hpiYear: number | null
  fetchedAt: string | null
  sources: DataSource[]
}

export interface HousingStats {
  zipCount: number
  medianHomeValue: number | null
  medianRent: number | null
  minHomeValue: number | null
  maxHomeValue: number | null
  minRent: number | null
  maxRent: number | null
  entries: HousingDataEntry[]
  meta?: DataMeta
}

export type Tenure = 'buy' | 'rent'

/** Work ZIP -> (home ZIP -> free-flow driving minutes). */
export type CommuteShard = Record<string, Record<string, number>>

export interface CommuteMeta {
  mode: 'drive'
  model: 'free-flow'
  maxMinutes: number
  source: string
  generatedAt: string
}

export interface AffordabilityInputs {
  annualIncome: number | null
  filingStatus: FilingStatus
  /** State whose income tax applies. Null means no state tax is included. */
  residenceState: StateCode | null
  tenure: Tenure
  comfortPct: number       // default 30 (% of take-home pay spent on housing)
  downPaymentPct: number   // 3-50, default 20
  interestRate: number     // e.g. 6.5
  loanTermYears: 15 | 30  // default 30
  // Advanced (optional overrides)
  propertyTaxRate: number  // default 1.1 (%)
  annualInsurance: number  // default 1500 ($)
  monthlyDebts: number     // default 0 ($) - car, student loans, credit cards
  hoaMonthly: number       // default 0 ($)
  frontDtiPct: number      // default 28 (%)
  backDtiPct: number       // default 36 (%)
  // Monthly spending (groceries, utilities, gas, etc.)
  monthlySpending: number  // default 0 ($)
  includeSpending: boolean // default false - whether to factor spending into affordability
  // Manual max price override
  manualMaxPrice: number | null      // User-set max price (null = use calculated)
  useManualMaxPrice: boolean          // Toggle between manual and calculated
}

export type AffordabilityTier = 'affordable' | 'stretch' | 'unaffordable' | 'unknown'

export interface StateAffordability {
  state: string           // "NY"
  stateName: string       // "New York"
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
