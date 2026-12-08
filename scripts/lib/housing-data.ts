import {
  acsWindow,
  APPRECIATION_YEARS,
  HPI_LEVELS,
  MAX_MARGIN_SHARE,
  MIN_OWNER_OCCUPIED_HOMES,
  MIN_POPULATION,
  OLDER_POPULATION_MEDIAN_AGE,
  QUALITY,
  TOP_CODED_HOME_VALUE,
  TOP_CODED_HOME_VALUE_SHOWN,
  TOP_CODED_RENT,
  TOP_CODED_RENT_SHOWN,
  TOP_CODED_TAX,
  MAX_TOP_CODED_VALUE_TO_INCOME,
  MIN_PLAUSIBLE_HOME_VALUE,
  MIN_PLAUSIBLE_RENT,
  MIN_SHARE_OF_COUNTY_RENT,
  MIN_SHARE_OF_COUNTY_VALUE,
  type HousingRecord,
  type HpiLevel,
  type RentAdjustment,
} from '../../src/shared/dataContract'
import { isCuratedAgeRestrictedZip } from '../../src/shared/ageRestricted'
import { resolveLocalTaxId } from '../../src/services/tax/localTax'
import { rentFactorForState } from './cpi'
import { NEW_BUYER_COUNTY_RULES, NEW_BUYER_PLACE_RULES, NEW_BUYER_STATE_RULES, newBuyerRate, topCodedEstimate, type RateTrend } from './newBuyerTax'
import { STATE_BY_FIPS } from './stateFips'

export const ACS_VARIABLES = {
  medianHomeValue: 'B25077_001E',
  homeValueMoe: 'B25077_001M',
  medianRent: 'B25064_001E',
  rentMoe: 'B25064_001M',
  medianHouseholdIncome: 'B19013_001E',
  population: 'B01003_001E',
  ownerOccupiedHomes: 'B25003_E002',
  medianAge: 'B01002_E001',
} as const

/** Plausible effective property tax rates in percent; anything outside is a data artifact of tiny samples. */
const MIN_TAX_RATE = 0.05
const MAX_TAX_RATE = 4

export type AcsField = keyof typeof ACS_VARIABLES

type OptionalAcsField = 'ownerOccupiedHomes' | 'medianAge'

export type AcsRecord = Record<Exclude<AcsField, OptionalAcsField>, number | null> & Partial<Record<OptionalAcsField, number | null>>

export interface HpiSeries {
  [year: number]: number
}

export interface Placement {
  state: string
  countyFips: string
  name?: string
  /** The incorporated place or CDP, or the county when the ZIP lies outside every place, so a ZIP is never listed by number alone. */
  placeFips?: string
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

export interface AcsEstimate {
  estimate: number | null
  moe: number | null
}

export const GEO_PREFIX = {
  nation: '0100000US',
  state: '0400000US',
  county: '0500000US',
  zcta: '860Z200US',
} as const

/**
 * Parses an ACS table-based summary file ("GEO_ID|B25077_E001|B25077_M001") and keeps the
 * first estimate and its margin of error for rows whose GEO_ID starts with the prefix.
 */
export function parseAcsBulkGeos(text: string, geoPrefix: string, variable = 0): Map<string, AcsEstimate> {
  const column = 1 + variable * 2
  const result = new Map<string, AcsEstimate>()
  const lines = text.split(/\r?\n/)
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]
    if (!line.startsWith(geoPrefix)) continue
    const cells = line.split('|')
    result.set(cells[0].slice(geoPrefix.length), { estimate: parseAcsNumber(cells[column]), moe: parseAcsNumber(cells[column + 1]) })
  }
  return result
}

/** Estimates for ZCTA rows, keyed by five-digit ZIP. */
export function parseAcsBulkTable(text: string): Map<string, number | null> {
  return new Map(zctaRows(parseAcsBulkGeos(text, GEO_PREFIX.zcta)).map(([zip, { estimate }]) => [zip, estimate]))
}

export function zctaRows(rows: Map<string, AcsEstimate>): Array<[string, AcsEstimate]> {
  return [...rows].flatMap(([key, value]): Array<[string, AcsEstimate]> => {
    const zip = normalizeZip(key)
    return zip ? [[zip, value]] : []
  })
}

/** Effective property tax rate in percent: median real estate taxes paid over median home value. */
export function effectiveTaxRate(taxes: number | null | undefined, value: number | null | undefined): number | null {
  if (!taxes || !value || taxes <= 0 || value <= 0) return null
  const rate = (taxes / value) * 100
  return rate >= MIN_TAX_RATE && rate <= MAX_TAX_RATE ? Math.round(rate * 100) / 100 : null
}

export interface TaxRates {
  /** County FIPS to rate. */
  county: Map<string, number>
  /** State abbreviation to rate. */
  state: Map<string, number>
  /** Counties whose median tax is top-coded, so the rate is a floor. */
  lowerBoundCounties: Set<string>
  /** Top-coded counties where a published rate replaced the floor, so the rate is an estimate. */
  estimatedCounties: Set<string>
  /** Census place GEOID to rate, for cities that are their own taxing unit. */
  place: Map<string, number>
  national: number
}

/** Brings a county's published rate forward with its FHFA price index; years and series come from the pipeline. */
export interface TaxTrendInput {
  latestYear: number
  countyHpi: Map<string, HpiSeries>
}

function rateTrend(input: TaxTrendInput | undefined, fips: string): RateTrend | undefined {
  const series = input?.countyHpi.get(fips)
  if (!input || !series) return undefined
  return {
    latestYear: input.latestYear,
    valueGrowthSince: (year) => {
      const base = series[year]
      const latest = series[input.latestYear]
      return base && latest ? latest / base : undefined
    },
  }
}

function withNewBuyerFloor(rate: number | null, rule: Parameters<typeof newBuyerRate>[0] | undefined, medianValue: number | null | undefined): number | null {
  const floor = rule ? newBuyerRate(rule, medianValue) : undefined
  if (floor === undefined) return rate
  return Math.max(rate ?? 0, floor)
}

/** County and state effective rates from B25103 (taxes) and B25077 (values) summary rows. */
export function buildTaxRates(taxes: Map<string, AcsEstimate>, values: Map<string, AcsEstimate>, stateTaxes: Map<string, AcsEstimate>, stateValues: Map<string, AcsEstimate>, national: number, trend?: TaxTrendInput): TaxRates {
  const county = new Map<string, number>()
  const lowerBoundCounties = new Set<string>()
  const estimatedCounties = new Set<string>()
  for (const fips of new Set([...taxes.keys(), ...Object.keys(NEW_BUYER_COUNTY_RULES)])) {
    const abbr = stateAbbrForFips(fips)
    if (!abbr) continue
    const tax = taxes.get(fips)?.estimate
    const medianValue = values.get(fips)?.estimate
    let rate = effectiveTaxRate(tax, medianValue)
    if (tax !== null && tax !== undefined && tax >= TOP_CODED_TAX) {
      const estimate = topCodedEstimate(fips, medianValue, rateTrend(trend, fips))
      if (estimate !== undefined && estimate > (rate ?? 0)) {
        rate = estimate
        estimatedCounties.add(fips)
      } else {
        lowerBoundCounties.add(fips)
      }
    }
    rate = withNewBuyerFloor(rate, NEW_BUYER_COUNTY_RULES[fips] ?? NEW_BUYER_STATE_RULES[abbr], medianValue)
    if (rate !== null) county.set(fips, rate)
  }
  const state = new Map<string, number>()
  for (const fips of stateTaxes.keys()) {
    const abbr = STATE_BY_FIPS[fips]?.abbr
    if (!abbr) continue
    const rate = withNewBuyerFloor(effectiveTaxRate(stateTaxes.get(fips)?.estimate, stateValues.get(fips)?.estimate), NEW_BUYER_STATE_RULES[abbr], stateValues.get(fips)?.estimate)
    if (rate !== null) state.set(abbr, rate)
  }
  const place = new Map<string, number>()
  for (const [placeFips, rule] of Object.entries(NEW_BUYER_PLACE_RULES)) {
    const rate = newBuyerRate(rule, values.get(rule.county)?.estimate)
    if (rate !== undefined) place.set(placeFips, rate)
  }
  return { county, state, lowerBoundCounties, estimatedCounties, place, national }
}

export function mergeAcsFields(
  fields: Map<AcsField, Map<string, number | null>>,
): Map<string, AcsRecord> {
  const zips = new Set<string>()
  for (const values of fields.values()) for (const zip of values.keys()) zips.add(zip)

  const merged = new Map<string, AcsRecord>()
  for (const zip of [...zips].sort()) {
    const record = {} as AcsRecord
    for (const field of Object.keys(ACS_VARIABLES) as AcsField[]) record[field] = fields.get(field)?.get(zip) ?? null
    merged.set(zip, record)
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

const BALANCE_SUFFIX = /\s+\(balance\)$/
const GOVERNMENT_SUFFIX = /\s+(?:(?:metropolitan|metro|consolidated|unified) government|urban county|city and borough)$/
const PLACE_SUFFIX = /\s+(?:city|town|village|borough|municipality|CDP|zona urbana|comunidad)$/

/** Removes the Census legal-status word once. Census writes it in lower case, so a name that is itself "... City" keeps it, as Carson City NV does with no suffix at all. */
export function cleanPlaceName(namelsad: string): string {
  const name = namelsad.trim().replace(BALANCE_SUFFIX, '')
  return GOVERNMENT_SUFFIX.test(name) ? name.replace(GOVERNMENT_SUFFIX, '') : name.replace(PLACE_SUFFIX, '')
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

const NEW_YORK_CITY_PLACE = '3651000'

/** The five boroughs are counties of one Census place, so ZIPs outside Manhattan would all read "New York". */
const NEW_YORK_BOROUGHS: Readonly<Record<string, string>> = { '36005': 'Bronx', '36047': 'Brooklyn', '36081': 'Queens', '36085': 'Staten Island' }

function placeName(place: { geoid: string; name: string }, countyFips: string): string {
  return place.geoid === NEW_YORK_CITY_PLACE ? NEW_YORK_BOROUGHS[countyFips] ?? 'New York' : cleanPlaceName(place.name)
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
      name: place && placeState ? `${placeName(place, county.geoid)}, ${placeState}` : `${county.name}, ${state}`,
      ...(place && placeState ? { placeFips: place.geoid } : {}),
    })
  }
  return placements
}

export interface Centroid {
  lat: number
  lon: number
}

export interface CountyMedians {
  value: Map<string, number>
  rent: Map<string, number>
}

export interface BuildInput {
  acs: Map<string, AcsRecord>
  taxRates?: TaxRates
  rentAdjustment?: RentAdjustment
  /** County median value and rent, for spotting ZIP figures far below their surroundings. */
  countyMedians?: CountyMedians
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
  const { acs, hpi, placements, centroids, cbsaByCounty, acsVintage, hpiYear, taxRates, rentAdjustment, countyMedians } = input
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

    const quality = qualityBits(values, placement ? {
      value: countyMedians?.value.get(placement.countyFips),
      rent: countyMedians?.rent.get(placement.countyFips),
    } : undefined) | taxRateBits(taxRates, placement) | (isCuratedAgeRestrictedZip(zip) ? QUALITY.AGE_RESTRICTED : 0)
    let homeValue = values.medianHomeValue
    if (quality & QUALITY.VALUE_TOP_CODED) {
      homeValue = TOP_CODED_HOME_VALUE_SHOWN
    } else if (homeValue !== null && selected) {
      const next = adjustHomeValue(homeValue, selected.series, midpoint, hpiYear)
      if (next !== null) homeValue = roundTo(next, 100)
    }
    const appreciation = selected ? appreciation5yr(selected.series, hpiYear) : null
    const rent = (quality & QUALITY.RENT_TOP_CODED)
      ? TOP_CODED_RENT_SHOWN
      : values.medianRent !== null && rentAdjustment
        ? Math.round(values.medianRent * rentFactorForState(rentAdjustment, placement?.state))
        : values.medianRent
    const taxRate = placement ? propertyTaxRate(taxRates, placement) : undefined
    const localTaxId = placement ? resolveLocalTaxId(placement) : null

    records.push({
      ...base,
      medianHomeValue: homeValue,
      medianRent: rent,
      ...(values.medianHouseholdIncome !== null ? { medianHouseholdIncome: values.medianHouseholdIncome } : {}),
      ...(appreciation !== null ? { appreciation5yr: appreciation } : {}),
      ...(selected ? { hpiLevel: selected.level } : {}),
      ...(taxRate !== undefined ? { propertyTaxRate: taxRate } : {}),
      ...(quality !== 0 ? { quality } : {}),
      ...(localTaxId ? { localTax: localTaxId } : {}),
    })
  }
  return records
}

function propertyTaxRate(taxRates: TaxRates | undefined, placement: Placement): number | undefined {
  const base = taxRates?.county.get(placement.countyFips) ?? taxRates?.state.get(placement.state)
  const city = placement.placeFips ? taxRates?.place.get(placement.placeFips) : undefined
  return city === undefined ? base : Math.max(base ?? 0, city)
}

function taxRateBits(taxRates: TaxRates | undefined, placement: Placement | undefined): number {
  if (!placement) return 0
  const localTax = resolveLocalTaxId(placement) ? QUALITY.LOCAL_INCOME_TAX : 0
  if (!taxRates) return localTax
  if (taxRates.estimatedCounties.has(placement.countyFips)) return localTax | QUALITY.TAX_RATE_ESTIMATED
  return localTax | (taxRates.lowerBoundCounties.has(placement.countyFips) ? QUALITY.TAX_RATE_LOWER_BOUND : 0)
}

function uncertain(estimate: number | null, moe: number | null): boolean {
  return estimate !== null && moe !== null && estimate > 0 && moe / estimate > MAX_MARGIN_SHARE
}

export interface CountyBenchmark {
  value?: number
  rent?: number
}

/** Flags figures the survey cannot pin down: wide margins of error, tiny populations, top-coded values, and values far below the county. */
export function qualityBits(values: AcsRecord, county?: CountyBenchmark): number {
  let bits = 0
  if (uncertain(values.medianHomeValue, values.homeValueMoe) || thinOwnerBase(values) || topCodedAgainstIncome(values) || implausiblyLow(values.medianHomeValue, MIN_PLAUSIBLE_HOME_VALUE, MIN_SHARE_OF_COUNTY_VALUE, county?.value)) bits |= QUALITY.LOW_VALUE_PRECISION
  if (uncertain(values.medianRent, values.rentMoe) || implausiblyLow(values.medianRent, MIN_PLAUSIBLE_RENT, MIN_SHARE_OF_COUNTY_RENT, county?.rent)) bits |= QUALITY.LOW_RENT_PRECISION
  if (values.population !== null && values.population < MIN_POPULATION) bits |= QUALITY.TINY_POPULATION
  if (values.medianAge != null && values.medianAge >= OLDER_POPULATION_MEDIAN_AGE) bits |= QUALITY.OLDER_POPULATION
  if (values.medianHomeValue !== null && values.medianHomeValue >= TOP_CODED_HOME_VALUE) bits |= QUALITY.VALUE_TOP_CODED
  if (values.medianRent !== null && values.medianRent >= TOP_CODED_RENT) bits |= QUALITY.RENT_TOP_CODED
  return bits
}

function thinOwnerBase(values: AcsRecord): boolean {
  return values.medianHomeValue !== null && values.ownerOccupiedHomes != null && values.ownerOccupiedHomes < MIN_OWNER_OCCUPIED_HOMES
}

function topCodedAgainstIncome(values: AcsRecord): boolean {
  const { medianHomeValue, medianHouseholdIncome } = values
  if (medianHomeValue === null || medianHomeValue < TOP_CODED_HOME_VALUE || !medianHouseholdIncome) return false
  return TOP_CODED_HOME_VALUE_SHOWN / medianHouseholdIncome > MAX_TOP_CODED_VALUE_TO_INCOME
}

function implausiblyLow(estimate: number | null, floor: number, countyShare: number, countyMedian: number | undefined): boolean {
  if (estimate === null || estimate <= 0) return false
  return estimate < floor || (countyMedian !== undefined && estimate < countyMedian * countyShare)
}

export function hasAcsValues(record: HousingRecord): boolean {
  return record.medianHomeValue !== null || record.medianRent !== null || record.medianHouseholdIncome !== undefined
}
