export type HomeType = 'any' | 'house' | 'townhome' | 'condo'
export type ListingSite = 'zillow' | 'redfin' | 'realtor'

export interface HomeSearchFilters {
  zip: string
  homeType: HomeType
  /** Null or 0 means no minimum. */
  minBeds: number | null
  /** Null or 0 means no minimum. */
  minBaths: number | null
  /** Whole dollars, null means no cap. */
  maxPrice: number | null
}

export const LISTING_SITES: ReadonlyArray<{ id: ListingSite; name: string }> = [
  { id: 'zillow', name: 'Zillow' },
  { id: 'redfin', name: 'Redfin' },
  { id: 'realtor', name: 'Realtor.com' },
]

export const HOME_TYPES: ReadonlyArray<{ id: HomeType; label: string }> = [
  { id: 'any', label: 'Any type' },
  { id: 'house', label: 'House' },
  { id: 'townhome', label: 'Townhome' },
  { id: 'condo', label: 'Condo' },
]

export const BED_OPTIONS = [0, 1, 2, 3, 4, 5] as const
export const BATH_OPTIONS = [0, 1, 2, 3, 4] as const

const MAX_PRICE_CAP = 100_000_000
const PRICE_STEP = 1000

const ZIP_PATTERN = /^\d{5}$/

export function isValidZip(zip: string): boolean {
  return ZIP_PATTERN.test(zip)
}

interface CleanFilters {
  zip: string
  homeType: HomeType
  minBeds: number
  minBaths: number
  maxPrice: number
}

// Sites want round numbers, and a rounded cap also reveals less about the exact budget.
function clean(filters: HomeSearchFilters): CleanFilters {
  const count = (value: number | null, max: number) =>
    value !== null && Number.isFinite(value) ? Math.min(max, Math.max(0, Math.floor(value))) : 0
  const price = filters.maxPrice !== null && Number.isFinite(filters.maxPrice) && filters.maxPrice > 0
    ? Math.min(MAX_PRICE_CAP, Math.round(filters.maxPrice / PRICE_STEP) * PRICE_STEP)
    : 0
  return {
    zip: filters.zip,
    homeType: filters.homeType,
    minBeds: count(filters.minBeds, 5),
    minBaths: count(filters.minBaths, 4),
    maxPrice: price,
  }
}

/** Search for the ZIP alone, used as the fallback when a site changes its filter format. */
export function buildZipOnlyUrl(site: ListingSite, zip: string): string {
  assertZip(zip)
  switch (site) {
    case 'zillow':
      return `https://www.zillow.com/homes/${zip}_rb/`
    case 'redfin':
      return `https://www.redfin.com/zipcode/${zip}`
    case 'realtor':
      return `https://www.realtor.com/realestateandhomes-search/${zip}`
  }
}

export function buildListingUrl(site: ListingSite, filters: HomeSearchFilters): string {
  assertZip(filters.zip)
  const f = clean(filters)
  switch (site) {
    case 'zillow':
      return zillowUrl(f)
    case 'redfin':
      return redfinUrl(f)
    case 'realtor':
      return realtorUrl(f)
  }
}

function assertZip(zip: string): void {
  if (!isValidZip(zip)) throw new Error(`Invalid ZIP: ${zip}`)
}

// Zillow keeps filters as JSON in searchQueryState. Property types are on by default, so a type is chosen by switching the others off.
const ZILLOW_TYPE_KEYS = ['sf', 'tow', 'con', 'apa', 'apco', 'mf', 'land', 'manu'] as const
const ZILLOW_KEPT_TYPES: Record<Exclude<HomeType, 'any'>, readonly string[]> = {
  house: ['sf'],
  townhome: ['tow'],
  condo: ['con'],
}

function zillowUrl(f: CleanFilters): string {
  const filterState: Record<string, unknown> = {}
  if (f.maxPrice > 0) filterState.price = { max: f.maxPrice }
  if (f.minBeds > 0) filterState.beds = { min: f.minBeds }
  if (f.minBaths > 0) filterState.baths = { min: f.minBaths }
  if (f.homeType !== 'any') {
    const kept = ZILLOW_KEPT_TYPES[f.homeType]
    for (const key of ZILLOW_TYPE_KEYS) if (!kept.includes(key)) filterState[key] = { value: false }
  }
  if (Object.keys(filterState).length === 0) return buildZipOnlyUrl('zillow', f.zip)
  const state = { usersSearchTerm: f.zip, filterState }
  return `${buildZipOnlyUrl('zillow', f.zip)}?searchQueryState=${encodeURIComponent(JSON.stringify(state))}`
}

const REDFIN_TYPES: Record<Exclude<HomeType, 'any'>, string> = {
  house: 'house',
  townhome: 'townhouse',
  condo: 'condo',
}

function redfinPrice(price: number): string {
  if (price >= 1_000_000) return `${price / 1_000_000}M`
  return `${price / 1000}k`
}

function redfinUrl(f: CleanFilters): string {
  const parts: string[] = []
  if (f.homeType !== 'any') parts.push(`property-type=${REDFIN_TYPES[f.homeType]}`)
  if (f.maxPrice > 0) parts.push(`max-price=${redfinPrice(f.maxPrice)}`)
  if (f.minBeds > 0) parts.push(`min-beds=${f.minBeds}`)
  if (f.minBaths > 0) parts.push(`min-baths=${f.minBaths}`)
  const base = buildZipOnlyUrl('redfin', f.zip)
  return parts.length === 0 ? base : `${base}/filter/${parts.join(',')}`
}

const REALTOR_TYPES: Record<Exclude<HomeType, 'any'>, string> = {
  house: 'single-family-home',
  townhome: 'townhomes',
  condo: 'condos',
}

function realtorUrl(f: CleanFilters): string {
  const segments: string[] = []
  if (f.homeType !== 'any') segments.push(`type-${REALTOR_TYPES[f.homeType]}`)
  if (f.minBeds > 0) segments.push(`beds-${f.minBeds}`)
  if (f.minBaths > 0) segments.push(`baths-${f.minBaths}`)
  if (f.maxPrice > 0) segments.push(`price-na-${f.maxPrice}`)
  const base = buildZipOnlyUrl('realtor', f.zip)
  return segments.length === 0 ? base : `${base}/${segments.join('/')}`
}

/** Rounds a comfortable price to a clean default for the max price field. */
export function defaultMaxPrice(comfortablePrice: number | null | undefined): number | null {
  if (comfortablePrice === null || comfortablePrice === undefined || !Number.isFinite(comfortablePrice) || comfortablePrice <= 0) return null
  return Math.max(PRICE_STEP, Math.round(comfortablePrice / 5000) * 5000)
}
