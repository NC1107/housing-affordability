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

export interface DataMeta {
  acsVintage: number | null
  acsMidpointYear?: number | null
  hpiYear: number | null
  fetchedAt: string | null
  sources: DataSource[]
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

/** Maps data file keys ("housing-data", "us-states", "zcta/CA") to fingerprinted file names under data/. */
export interface DataManifest {
  files: Record<string, string>
}

export function resolveDataFile(manifest: DataManifest, key: string): string {
  const name = manifest.files[key]
  if (!name) throw new Error(`Data manifest has no entry for ${key}; run npm run fetch-data`)
  return name
}
