export type HpiLevel = 'zip5' | 'zip3' | 'county' | 'cbsa' | 'state'

/** Finest to coarsest FHFA geography; the first level with every required year wins. */
export const HPI_LEVELS: readonly HpiLevel[] = ['zip5', 'zip3', 'county', 'cbsa', 'state']

export const ACS_WINDOW_YEARS = 5
export const APPRECIATION_YEARS = 5

/** Years the 5-year ACS covers, e.g. vintage 2024 -> 2020-2024. */
export function acsWindow(vintage: number): { start: number; end: number; midpoint: number } {
  const start = vintage - ACS_WINDOW_YEARS + 1
  return { start, end: vintage, midpoint: Math.round((start + vintage) / 2) }
}

export interface DataSource {
  name: string
  url: string
  license: string
}

/**
 * Per-ZIP data quality bits. The low-precision bits mean the ACS margin of error exceeds
 * MAX_MARGIN_SHARE of the estimate, or the figure is implausibly far below its county's median;
 * the top-coded bits mean the survey only reports "or more". TAX_RATE_LOWER_BOUND means the
 * county's median real estate tax is top-coded at TOP_CODED_TAX, so the rate shown is a floor.
 * TAX_RATE_ESTIMATED means that floor was replaced by an estimate from published county rates.
 * OLDER_POPULATION means the ZIP's median age is OLDER_POPULATION_MEDIAN_AGE or more. It describes who lives
 * there, not who may buy, and many such ZIPs are ordinary rural or small-town markets, so it only informs.
 * AGE_RESTRICTED means the ZIP is on the curated list of communities limited to residents aged 55 and older
 * (AGE_RESTRICTED_ZIPS), whose prices a typical buyer cannot use; those ZIPs are never named a cheapest pick.
 * LOCAL_INCOME_TAX means the ZIP's county or city levies an income tax of its own, modeled or not (see HousingRecord.localTax).
 */
export const QUALITY = {
  LOW_VALUE_PRECISION: 1,
  LOW_RENT_PRECISION: 2,
  TINY_POPULATION: 4,
  VALUE_TOP_CODED: 8,
  RENT_TOP_CODED: 16,
  TAX_RATE_LOWER_BOUND: 32,
  TAX_RATE_ESTIMATED: 64,
  OLDER_POPULATION: 128,
  LOCAL_INCOME_TAX: 256,
  AGE_RESTRICTED: 512,
} as const

export const MAX_MARGIN_SHARE = 0.3
export const MIN_POPULATION = 500

/**
 * A median home value that rests on fewer owner-occupied homes than this is too thin to trust: the
 * 5-year survey samples a handful of homes (20006 in Washington, DC has 43 owner-occupied homes).
 */
export const MIN_OWNER_OCCUPIED_HOMES = 100

/** Median age at which a ZIP counts as an older population: Sun City AZ is 72, The Villages FL 75, and rural Letcher County KY 65. */
export const OLDER_POPULATION_MEDIAN_AGE = 65

/** ACS reports home values at or above this as "$2,000,000+" and rents at or above this as "$3,500+". */
export const TOP_CODED_HOME_VALUE = 2_000_001
export const TOP_CODED_RENT = 3_501

/** Top-coded figures are stored as the stated lower bound, so "$3,500+" is exactly what the data holds. */
export const TOP_CODED_HOME_VALUE_SHOWN = 2_000_000
export const TOP_CODED_RENT_SHOWN = 3_500

/** B25103 reports a median real estate tax of this or more as "$10,000+" and stores 10001. */
export const TOP_CODED_TAX = 10_001

/** Values and rents below these absolute floors, or far under the county median, are ACS artifacts rather than markets. */
export const MIN_PLAUSIBLE_HOME_VALUE = 30_000
export const MIN_PLAUSIBLE_RENT = 300
export const MIN_SHARE_OF_COUNTY_VALUE = 0.2
export const MIN_SHARE_OF_COUNTY_RENT = 0.3

/** A top-coded value this many times the ZIP's median household income is a sample artifact, not a market (Doral 33122: 20x). */
export const MAX_TOP_CODED_VALUE_TO_INCOME = 15

export type QualityKind = 'value' | 'rent'

/** False for ZIPs whose figure of the given kind is too uncertain to name as a cheapest or best pick. */
export function isReliable(quality: number | undefined, kind: QualityKind): boolean {
  const bits = QUALITY.TINY_POPULATION | (kind === 'value' ? QUALITY.LOW_VALUE_PRECISION : QUALITY.LOW_RENT_PRECISION)
  return ((quality ?? 0) & bits) === 0
}

/** True for ZIPs flagged "Low confidence": either figure is too uncertain to be counted as a fit. */
export function isLowConfidence(quality: number | undefined): boolean {
  return !isReliable(quality, 'value') || !isReliable(quality, 'rent')
}

/** Whether the figure a tier is judged on (home value when buying, rent when renting) is too uncertain to count as a fit. */
export function isThinFor(quality: number | undefined, kind: QualityKind): boolean {
  return !isReliable(quality, kind) || isTopCoded(quality, kind) || (kind === 'value' && isAgeRestrictedZip(quality))
}

export function isTaxRateLowerBound(quality: number | undefined): boolean {
  return ((quality ?? 0) & QUALITY.TAX_RATE_LOWER_BOUND) !== 0
}

export function isTaxRateEstimated(quality: number | undefined): boolean {
  return ((quality ?? 0) & QUALITY.TAX_RATE_ESTIMATED) !== 0
}

export function isLocalIncomeTaxZip(quality: number | undefined): boolean {
  return ((quality ?? 0) & QUALITY.LOCAL_INCOME_TAX) !== 0
}

/** True for ZIPs whose median age is 65 or more. Informational: it does not say that housing is age-restricted. */
export function isOlderPopulationZip(quality: number | undefined): boolean {
  return ((quality ?? 0) & QUALITY.OLDER_POPULATION) !== 0
}

/** True for ZIPs on the curated list of 55-and-older communities, which must not be named as the cheapest or best pick. */
export function isAgeRestrictedZip(quality: number | undefined): boolean {
  return ((quality ?? 0) & QUALITY.AGE_RESTRICTED) !== 0
}

export function isTopCoded(quality: number | undefined, kind: QualityKind): boolean {
  return ((quality ?? 0) & (kind === 'value' ? QUALITY.VALUE_TOP_CODED : QUALITY.RENT_TOP_CODED)) !== 0
}

/** State and national local-cost tables shipped with the data, so ZIPs without a county rate still get a local figure. */
export interface LocalCostTables {
  /** Typical annual homeowners (HO-3) premium by state, dollars. */
  stateInsurance: Record<string, number>
  /** Effective property tax rate by state, percent of home value (ACS B25103 / B25077). */
  stateTaxRate: Record<string, number>
  nationalInsurance: number
  nationalTaxRate: number
  insuranceSource: DataSource & { year: number }
}

export type CpiRegion = 'Northeast' | 'Midwest' | 'South' | 'West'

/** How rents were brought forward: rent x (rent CPI latest / rent CPI midpoint) / (all-items CPI end / all-items CPI midpoint). */
export interface RentAdjustment {
  fromYear: number
  toYear: number
  factorByRegion: Record<CpiRegion, number>
  nationalFactor: number
}

export interface DataMeta {
  acsVintage: number | null
  acsMidpointYear?: number | null
  hpiYear: number | null
  fetchedAt: string | null
  sources: DataSource[]
  localCosts?: LocalCostTables
  rentAdjustment?: RentAdjustment
}

/** One ZIP in the decoded housing data. Optional fields are absent, never null, when unknown. */
export interface HousingRecord {
  zip: string
  lat: number
  lon: number
  state?: string
  name?: string
  medianHomeValue: number | null
  medianRent: number | null
  medianHouseholdIncome?: number
  appreciation5yr?: number
  hpiLevel?: HpiLevel
  /** County effective property tax rate in percent, falling back to the state's when the county has none. */
  propertyTaxRate?: number
  /** Sum of QUALITY bits; absent means none. */
  quality?: number
  /** Id of the local income tax rule the ZIP falls under (see resolveLocalTaxId); absent means none. */
  localTax?: string
}

/** Work ZIP -> (home ZIP -> free-flow driving minutes). */
export type CommuteShard = Record<string, Record<string, number>>

export interface CommuteMeta {
  mode: 'drive'
  model: 'free-flow'
  maxMinutes: number
  source: string
  generatedAt: string
}

/** What the national tier counts and state ranking need from one ZIP, so they can be computed without loading every state's file. */
export interface TierRecord {
  zip: string
  state?: string
  medianHomeValue: number | null
  medianRent: number | null
  propertyTaxRate?: number
  quality?: number
}

/** One ZIP in the place-name index behind the search box. */
export interface SearchRecord {
  zip: string
  state?: string
  name?: string
}

/** The shard that holds ZIPs with no state. */
export const OTHER_SHARD = 'other'

export const HOUSING_NATIONAL_KEY = 'housing/national'
export const HOUSING_TIERS_KEY = 'housing/tiers'
export const HOUSING_SEARCH_KEY = 'housing/search'

export function housingShardKey(code: string): string {
  return `housing/${code}`
}

/** Maps data file keys ("housing/national", "us-states", "zcta/CA") to fingerprinted file names under data/. */
export interface DataManifest {
  files: Record<string, string>
}

export function resolveDataFile(manifest: DataManifest, key: string): string {
  const name = manifest.files[key]
  if (!name) throw new Error(`Data manifest has no entry for ${key}; run npm run fetch-data`)
  return name
}
