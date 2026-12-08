import {
  acsWindow,
  APPRECIATION_YEARS,
  HPI_LEVELS,
  type HousingRecord,
  type HpiLevel,
} from '../../src/shared/dataContract'
import { STATE_BY_FIPS } from './stateFips'

export const ACS_VARIABLES = {
  medianHomeValue: 'B25077_001E',
  medianRent: 'B25064_001E',
  medianHouseholdIncome: 'B19013_001E',
} as const

export type AcsField = keyof typeof ACS_VARIABLES

export type AcsRecord = Record<AcsField, number | null>

export interface HpiSeries {
  [year: number]: number
}

export interface Placement {
  state: string
  countyFips: string
  name?: string
}

export type HpiIndex = Record<HpiLevel, Map<string, HpiSeries>>

function stateAbbrForFips(geoid: string): string | undefined {
  return STATE_BY_FIPS[geoid.slice(0, 2)]?.abbr
}

/** The Census API reports suppressed estimates as large negative sentinels such as -666666666. */
export function parseAcsNumber(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === '') return null
  const value = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(value) || value < 0) return null
  return value
}

export function normalizeZip(raw: string): string | null {
  const digits = raw.trim()
  return /^\d{1,5}$/.test(digits) ? digits.padStart(5, '0') : null
}

export function normalizeZip3(raw: string): string | null {
  const digits = raw.trim()
  return /^\d{1,3}$/.test(digits) ? digits.padStart(3, '0') : null
}

export function normalizeCountyFips(raw: string): string | null {
  const digits = raw.trim()
  return /^\d{4,5}$/.test(digits) ? digits.padStart(5, '0') : null
}

export function normalizeCbsaCode(raw: string): string | null {
  const digits = raw.trim()
  return /^\d{5}$/.test(digits) ? digits : null
}

export function normalizeStateAbbr(raw: string): string | null {
  const abbr = raw.trim().toUpperCase()
  return /^[A-Z]{2}$/.test(abbr) ? abbr : null
}

/**
 * Parses an ACS table-based summary file ("GEO_ID|B25077_E001|B25077_M001")
 * and keeps the estimate column for ZCTA rows (GEO_ID ends in "US" + ZIP).
 */
export function parseAcsBulkTable(text: string): Map<string, number | null> {
  const result = new Map<string, number | null>()
  const lines = text.split(/\r?\n/)
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]
    if (!line.startsWith('860Z200US')) continue
    const [geoId, estimate] = line.split('|')
    const zip = normalizeZip(geoId.slice('860Z200US'.length))
    if (zip) result.set(zip, parseAcsNumber(estimate))
  }
  return result
}

/** Parses the JSON array-of-arrays the Census Data API returns for `for=zip code tabulation area:*`. */
export function parseAcsApiResponse(rows: unknown): Map<AcsField, Map<string, number | null>> {
  if (!Array.isArray(rows) || rows.length < 2 || !Array.isArray(rows[0])) {
    throw new Error('Unexpected Census API response shape')
  }
  const header = rows[0] as string[]
  const zipIndex = header.indexOf('zip code tabulation area')
  if (zipIndex < 0) throw new Error('Census API response has no ZCTA column')

  const result = new Map<AcsField, Map<string, number | null>>()
  for (const field of Object.keys(ACS_VARIABLES) as AcsField[]) {
    const column = header.indexOf(ACS_VARIABLES[field])
    if (column < 0) throw new Error(`Census API response is missing ${ACS_VARIABLES[field]}`)
    const values = new Map<string, number | null>()
    for (const row of rows.slice(1) as Array<Array<string | number | null>>) {
      const zip = normalizeZip(String(row[zipIndex]))
      if (zip) values.set(zip, parseAcsNumber(row[column]))
    }
    result.set(field, values)
  }
  return result
}

export function mergeAcsFields(
  fields: Map<AcsField, Map<string, number | null>>,
): Map<string, AcsRecord> {
  const zips = new Set<string>()
  for (const values of fields.values()) for (const zip of values.keys()) zips.add(zip)

  const merged = new Map<string, AcsRecord>()
  for (const zip of [...zips].sort()) {
    merged.set(zip, {
      medianHomeValue: fields.get('medianHomeValue')?.get(zip) ?? null,
      medianRent: fields.get('medianRent')?.get(zip) ?? null,
      medianHouseholdIncome: fields.get('medianHouseholdIncome')?.get(zip) ?? null,
    })
  }
  return merged
}

/**
 * Builds per-geography HPI series from rows where the key, year and HPI column
 * indexes are given. Non-numeric cells (the file uses "." for gaps) are skipped.
 */
export function buildHpiSeries(
  rows: Array<Array<unknown>>,
  columns: { key: number; year: number; hpi: number },
  normalizeKey: (raw: string) => string | null = normalizeZip,
): { series: Map<string, HpiSeries>; latestYear: number | null } {
  const series = new Map<string, HpiSeries>()
  let latestYear: number | null = null
  for (const row of rows) {
    const key = normalizeKey(String(row[columns.key] ?? ''))
    const year = Number(row[columns.year])
    const hpi = Number(row[columns.hpi])
    if (!key || !Number.isInteger(year) || !Number.isFinite(hpi) || hpi <= 0) continue
    const existing = series.get(key) ?? {}
    existing[year] = hpi
    series.set(key, existing)
    if (latestYear === null || year > latestYear) latestYear = year
  }
  return { series, latestYear }
}

export function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step
}

/** value_now = acs_value * HPI(latestYear) / HPI(midpoint); null when either index is missing. */
export function adjustHomeValue(
  acsValue: number,
  hpi: HpiSeries | undefined,
  midpointYear: number,
  latestYear: number,
): number | null {
  const base = hpi?.[midpointYear]
  const latest = hpi?.[latestYear]
  if (base === undefined || latest === undefined) return null
  return acsValue * (latest / base)
}

/** Percent change of the HPI over the trailing five years, to one decimal. */
export function appreciation5yr(hpi: HpiSeries | undefined, latestYear: number): number | null {
  const start = hpi?.[latestYear - APPRECIATION_YEARS]
  const latest = hpi?.[latestYear]
  if (start === undefined || latest === undefined) return null
  return Math.round((latest / start - 1) * 1000) / 10
}

/**
 * First level in the chain (ZIP5, ZIP3, county, CBSA, state) whose index covers every
 * year the adjustment and the appreciation figure need.
 */
export function selectHpi(
  index: HpiIndex,
  keys: Record<HpiLevel, string | undefined>,
  years: number[],
): { level: HpiLevel; series: HpiSeries } | null {
  for (const level of HPI_LEVELS) {
    const key = keys[level]
    const series = key === undefined ? undefined : index[level].get(key)
    if (series && years.every((year) => series[year] !== undefined)) return { level, series }
  }
  return null
}

/**
 * Maps county FIPS to CBSA code from the Census delineation file (list 1).
 * Metropolitan division codes are not used because the FHFA CBSA index is
 * published for whole CBSAs only.
 */
export function parseCbsaCrosswalk(rows: Array<Array<unknown>>): Map<string, string> {
  const headerIndex = rows.findIndex((row) => row.includes('CBSA Code'))
  if (headerIndex < 0) throw new Error('CBSA delineation header row not found')
  const header = rows[headerIndex].map((cell) => String(cell ?? ''))
  const cbsaCol = header.indexOf('CBSA Code')
  const stateCol = header.indexOf('FIPS State Code')
  const countyCol = header.indexOf('FIPS County Code')
  if ([stateCol, countyCol].some((c) => c < 0)) {
    throw new Error('CBSA delineation file is missing FIPS code columns')
  }

  const crosswalk = new Map<string, string>()
  for (const row of rows.slice(headerIndex + 1)) {
    const cbsa = normalizeCbsaCode(String(row[cbsaCol] ?? ''))
    const county = normalizeCountyFips(`${String(row[stateCol] ?? '').trim()}${String(row[countyCol] ?? '').trim()}`)
    if (cbsa && county) crosswalk.set(county, cbsa)
  }
  return crosswalk
}

interface RelationshipRow {
  zip: string
  geoid: string
  name: string
  area: number
}

function parseRelationshipFile(
  text: string,
  idColumn: string,
  nameColumn: string,
): RelationshipRow[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/)
  const header = lines[0].split('|')
  const zipCol = header.indexOf('GEOID_ZCTA5_20')
  const idCol = header.indexOf(idColumn)
  const nameCol = header.indexOf(nameColumn)
  const areaCol = header.indexOf('AREALAND_PART')
  if ([zipCol, idCol, nameCol, areaCol].some((c) => c < 0)) {
    throw new Error(`Relationship file is missing expected columns (${idColumn})`)
  }

  const rows: RelationshipRow[] = []
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split('|')
    const zip = normalizeZip(cols[zipCol] ?? '')
    if (!zip || !cols[idCol]) continue
    rows.push({ zip, geoid: cols[idCol], name: cols[nameCol], area: Number(cols[areaCol]) || 0 })
  }
  return rows
}

export function largestPartByZip(rows: RelationshipRow[]): Map<string, RelationshipRow> {
  const best = new Map<string, RelationshipRow>()
  for (const row of rows) {
    const current = best.get(row.zip)
    if (!current || row.area > current.area || (row.area === current.area && row.geoid < current.geoid)) {
      best.set(row.zip, row)
    }
  }
  return best
}

const PLACE_SUFFIX = /\s+(city|town|village|borough|municipality|CDP|zona urbana|comunidad|city and borough|urban county|metropolitan government.*|consolidated government.*|unified government.*|\(balance\))$/i

export function cleanPlaceName(namelsad: string): string {
  let name = namelsad.trim()
  for (let i = 0; i < 2; i++) name = name.replace(PLACE_SUFFIX, '')
  return name
}

/**
 * Assigns each ZCTA the state of the county covering most of its land and the
 * name of the incorporated place or CDP covering most of it, using the Census
 * 2020 ZCTA relationship files.
 */
/** Maps each ZCTA to the county covering most of its land. */
export function buildCountyByZip(countyText: string): Map<string, string> {
  const counties = largestPartByZip(parseRelationshipFile(countyText, 'GEOID_COUNTY_20', 'NAMELSAD_COUNTY_20'))
  return new Map([...counties].map(([zip, county]) => [zip, county.geoid]))
}

export function buildPlacements(countyText: string, placeText: string): Map<string, Placement> {
  const counties = largestPartByZip(parseRelationshipFile(countyText, 'GEOID_COUNTY_20', 'NAMELSAD_COUNTY_20'))
  const places = largestPartByZip(parseRelationshipFile(placeText, 'GEOID_PLACE_20', 'NAMELSAD_PLACE_20'))

  const placements = new Map<string, Placement>()
  for (const [zip, county] of counties) {
    const state = stateAbbrForFips(county.geoid)
    if (!state) continue
    const place = places.get(zip)
    const placeState = place ? stateAbbrForFips(place.geoid) : undefined
    placements.set(zip, {
      state,
      countyFips: county.geoid,
      ...(place && placeState ? { name: `${cleanPlaceName(place.name)}, ${placeState}` } : {}),
    })
  }
  return placements
}

export interface Centroid {
  lat: number
  lon: number
}

export interface BuildInput {
  acs: Map<string, AcsRecord>
  hpi: HpiIndex
  placements: Map<string, Placement>
  centroids: Map<string, Centroid>
  cbsaByCounty: Map<string, string>
  acsVintage: number
  hpiYear: number
}

/**
 * Combines the sources into one record per ZIP that has a centroid, in ZIP order. ZIPs with a
 * centroid but no ACS values stay in as empty records so they remain valid work locations.
 */
export function buildHousingRecords(input: BuildInput): HousingRecord[] {
  const { acs, hpi, placements, centroids, cbsaByCounty, acsVintage, hpiYear } = input
  const { midpoint } = acsWindow(acsVintage)
  const requiredYears = [midpoint, hpiYear - APPRECIATION_YEARS, hpiYear]
  const records: HousingRecord[] = []

  for (const zip of [...centroids.keys()].sort()) {
    const { lat, lon } = centroids.get(zip)!
    const values = acs.get(zip)
    const placement = placements.get(zip)
    const base = {
      zip,
      lat,
      lon,
      ...(placement ? { state: placement.state } : {}),
      ...(placement?.name ? { name: placement.name } : {}),
    }
    const hasAnyValue = values && (values.medianHomeValue !== null || values.medianRent !== null || values.medianHouseholdIncome !== null)
    if (!hasAnyValue) {
      records.push({ ...base, medianHomeValue: null, medianRent: null })
      continue
    }

    const selected = selectHpi(
      hpi,
      {
        zip5: zip,
        zip3: zip.slice(0, 3),
        county: placement?.countyFips,
        cbsa: placement ? cbsaByCounty.get(placement.countyFips) : undefined,
        state: placement?.state,
      },
      requiredYears,
    )

    let homeValue = values.medianHomeValue
    if (homeValue !== null && selected) {
      const next = adjustHomeValue(homeValue, selected.series, midpoint, hpiYear)
      if (next !== null) homeValue = roundTo(next, 100)
    }
    const appreciation = selected ? appreciation5yr(selected.series, hpiYear) : null

    records.push({
      ...base,
      medianHomeValue: homeValue,
      medianRent: values.medianRent,
      ...(values.medianHouseholdIncome !== null ? { medianHouseholdIncome: values.medianHouseholdIncome } : {}),
      ...(appreciation !== null ? { appreciation5yr: appreciation } : {}),
      ...(selected ? { hpiLevel: selected.level } : {}),
    })
  }
  return records
}

export function hasAcsValues(record: HousingRecord): boolean {
  return record.medianHomeValue !== null || record.medianRent !== null || record.medianHouseholdIncome !== undefined
}
