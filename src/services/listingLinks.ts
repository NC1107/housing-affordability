export type HomeType = 'house' | 'townhome' | 'condo' | 'multifamily' | 'land' | 'manufactured'
export type ListingSite = 'zillow' | 'redfin' | 'realtor'

export interface HomeSearchFilters {
  zip: string
  /** Empty means any type. */
  homeTypes: ReadonlyArray<HomeType>
  /** For every number below, null or 0 means no limit. */
  minBeds: number | null
  maxBeds: number | null
  minBaths: number | null
  /** Whole dollars. */
  minPrice: number | null
  maxPrice: number | null
  minSqft: number | null
  maxSqft: number | null
  /** Lot size in square feet. */
  minLotSqft: number | null
  minGarage: number | null
  /** 1 means a single story only; 2 or more means at least that many. */
  stories: number | null
  minYearBuilt: number | null
  /** Monthly dollars. */
  maxHoa: number | null
}

export const NO_FILTERS: Omit<HomeSearchFilters, 'zip'> = {
  homeTypes: [],
  minBeds: null,
  maxBeds: null,
  minBaths: null,
  minPrice: null,
  maxPrice: null,
  minSqft: null,
  maxSqft: null,
  minLotSqft: null,
  minGarage: null,
  stories: null,
  minYearBuilt: null,
  maxHoa: null,
}

export const LISTING_SITES: ReadonlyArray<{ id: ListingSite; name: string }> = [
  { id: 'zillow', name: 'Zillow' },
  { id: 'redfin', name: 'Redfin' },
  { id: 'realtor', name: 'Realtor.com' },
]

export const HOME_TYPES: ReadonlyArray<{ id: HomeType; label: string }> = [
  { id: 'house', label: 'House' },
  { id: 'townhome', label: 'Townhouse' },
  { id: 'condo', label: 'Condo' },
  { id: 'multifamily', label: 'Multi-family' },
  { id: 'land', label: 'Land' },
  { id: 'manufactured', label: 'Manufactured' },
]

export const BED_OPTIONS = [1, 2, 3, 4, 5] as const
export const BATH_OPTIONS = [1, 2, 3, 4] as const
export const GARAGE_OPTIONS = [1, 2, 3] as const
export const STORY_OPTIONS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 1, label: 'Single story' },
  { value: 2, label: '2+' },
  { value: 3, label: '3+' },
]
export const YEAR_BUILT_OPTIONS = [1960, 1980, 1990, 2000, 2010, 2020] as const
export const HOA_OPTIONS = [100, 200, 300, 500] as const
export const SQFT_OPTIONS = [1000, 1500, 2000, 2500, 3000, 4000, 5000] as const

export const LOT_OPTIONS: ReadonlyArray<{ sqft: number; label: string }> = [
  { sqft: 2000, label: '2,000 sq ft' },
  { sqft: 4500, label: '4,500 sq ft' },
  { sqft: 6500, label: '6,500 sq ft' },
  { sqft: 8000, label: '8,000 sq ft' },
  { sqft: 10890, label: '1/4 acre' },
  { sqft: 21780, label: '1/2 acre' },
  { sqft: 43560, label: '1 acre' },
  { sqft: 87120, label: '2 acres' },
]

const MAX_PRICE_CAP = 100_000_000
const PRICE_STEP = 1000

const ZIP_PATTERN = /^\d{5}$/

export function isValidZip(zip: string): boolean {
  return ZIP_PATTERN.test(zip)
}

export function isPositive(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value > 0
}

/** True when a lower bound sits above its upper bound. */
export function isRangeInverted(min: number | null, max: number | null): boolean {
  return isPositive(min) && isPositive(max) && min > max
}

interface CleanFilters {
  zip: string
  types: HomeType[]
  minBeds: number
  maxBeds: number
  minBaths: number
  minPrice: number
  maxPrice: number
  minSqft: number
  maxSqft: number
  minLotSqft: number
  minGarage: number
  stories: number
  minYearBuilt: number
  maxHoa: number
}

// Sites want round numbers, and a rounded cap also reveals less about the exact budget.
function clean(filters: HomeSearchFilters): CleanFilters {
  const whole = (value: number | null, max: number) => (isPositive(value) ? Math.min(max, Math.floor(value)) : 0)
  const price = (value: number | null) =>
    isPositive(value) ? Math.min(MAX_PRICE_CAP, Math.round(value / PRICE_STEP) * PRICE_STEP) : 0
  const c: CleanFilters = {
    zip: filters.zip,
    types: HOME_TYPES.map((t) => t.id).filter((id) => filters.homeTypes.includes(id)),
    minBeds: whole(filters.minBeds, 5),
    maxBeds: whole(filters.maxBeds, 5),
    minBaths: whole(filters.minBaths, 4),
    minPrice: price(filters.minPrice),
    maxPrice: price(filters.maxPrice),
    minSqft: whole(filters.minSqft, 100_000),
    maxSqft: whole(filters.maxSqft, 100_000),
    minLotSqft: whole(filters.minLotSqft, 10_000_000),
    minGarage: whole(filters.minGarage, 3),
    stories: whole(filters.stories, 3),
    minYearBuilt: whole(filters.minYearBuilt, 2100),
    maxHoa: whole(filters.maxHoa, 100_000),
  }
  // A max below its min can match nothing, so the max is dropped rather than sending an empty search.
  if (c.maxBeds && c.minBeds > c.maxBeds) c.maxBeds = 0
  if (c.maxPrice && c.minPrice > c.maxPrice) c.maxPrice = 0
  if (c.maxSqft && c.minSqft > c.maxSqft) c.maxSqft = 0
  return c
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

const ZILLOW_TYPE_KEYS: Record<HomeType, string> = {
  house: 'sf',
  townhome: 'tow',
  condo: 'con',
  multifamily: 'mf',
  land: 'land',
  manufactured: 'manu',
}

interface Range {
  min?: number
  max?: number
}

function range(min: number, max: number): Range | null {
  if (min <= 0 && max <= 0) return null
  return { ...(min > 0 ? { min } : {}), ...(max > 0 ? { max } : {}) }
}

// The ZIP only survives in searchQueryState via usersSearchTerm; adding mapBounds or a region makes Zillow drop it.
function zillowUrl(f: CleanFilters): string {
  const filterState: Record<string, unknown> = {}
  const price = range(f.minPrice, f.maxPrice)
  if (price) filterState.price = price
  const beds = range(f.minBeds, f.maxBeds)
  if (beds) filterState.beds = beds
  const baths = range(f.minBaths, 0)
  if (baths) filterState.baths = baths
  const sqft = range(f.minSqft, f.maxSqft)
  if (sqft) filterState.sqft = sqft
  if (f.minLotSqft > 0) filterState.lot = { min: f.minLotSqft }
  if (f.minGarage > 0) filterState.parks = { min: f.minGarage }
  // Zillow can only ask for single-story homes, not for a minimum number of stories.
  if (f.stories === 1) filterState.sto = { value: true }
  if (f.minYearBuilt > 0) filterState.built = { min: f.minYearBuilt }
  if (f.maxHoa > 0) filterState.hoa = { max: f.maxHoa }
  if (f.types.length > 0) {
    for (const id of Object.keys(ZILLOW_TYPE_KEYS) as HomeType[]) {
      filterState[ZILLOW_TYPE_KEYS[id]] = { value: f.types.includes(id) }
    }
    filterState.apa = { value: false }
  }
  const base = buildZipOnlyUrl('zillow', f.zip)
  if (Object.keys(filterState).length === 0) return base
  const state = { pagination: {}, usersSearchTerm: f.zip, filterState, isListVisible: true }
  return `https://www.zillow.com/homes/for_sale/${f.zip}_rb/?searchQueryState=${encodeURIComponent(JSON.stringify(state))}`
}

/** Values copied from Redfin searches the owner set up by hand. */
const REDFIN_TYPES: Record<HomeType, string> = {
  house: 'house',
  townhome: 'townhouse',
  condo: 'condo',
  multifamily: 'multifamily',
  land: 'land',
  manufactured: 'manufactured',
}

/** Values copied from a Realtor.com search the owner set up by hand. */
const REALTOR_TYPES: Partial<Record<HomeType, string>> = {
  house: 'single-family-home',
  townhome: 'townhome',
  condo: 'condo',
  multifamily: 'multi-family-home',
  land: 'land',
  manufactured: 'mfd-mobile-home',
}

function compact(value: number, unit: number, suffix: string): string {
  return `${Number((value / unit).toFixed(3))}${suffix}`
}

function redfinPrice(price: number): string {
  return price >= 1_000_000 ? compact(price, 1_000_000, 'M') : compact(price, 1000, 'k')
}

function redfinSqft(sqft: number): string {
  return sqft >= 1000 ? `${compact(sqft, 1000, 'k')}-sqft` : `${sqft}-sqft`
}

const ACRE = 43_560

// Redfin writes lots from a quarter acre up in acres and smaller ones in thousands of square feet, as its own lot menu does.
function redfinLot(sqft: number): string {
  return sqft >= ACRE / 4 ? `${Number((sqft / ACRE).toFixed(2))}-acre` : redfinSqft(sqft)
}

// One parameter Redfin does not recognise makes it drop every filter in the link, so only names seen in a real Redfin search are sent.
function redfinUrl(f: CleanFilters): string {
  const parts: string[] = []
  if (f.types.length > 0) parts.push(`property-type=${f.types.map((t) => REDFIN_TYPES[t]).join('+')}`)
  if (f.minPrice > 0) parts.push(`min-price=${redfinPrice(f.minPrice)}`)
  if (f.maxPrice > 0) parts.push(`max-price=${redfinPrice(f.maxPrice)}`)
  if (f.minBeds > 0) parts.push(`min-beds=${f.minBeds}`)
  if (f.maxBeds > 0) parts.push(`max-beds=${f.maxBeds}`)
  if (f.minBaths > 0) parts.push(`min-baths=${f.minBaths}`)
  if (f.minSqft > 0) parts.push(`min-sqft=${redfinSqft(f.minSqft)}`)
  if (f.maxSqft > 0) parts.push(`max-sqft=${redfinSqft(f.maxSqft)}`)
  if (f.minYearBuilt > 0) parts.push(`min-year-built=${f.minYearBuilt}`)
  if (f.minGarage > 0) parts.push(`min-parking=${f.minGarage}`)
  if (f.minLotSqft > 0) parts.push(`min-lot-size=${redfinLot(f.minLotSqft)}`)
  if (f.maxHoa > 0) parts.push(`hoa=${f.maxHoa}`)
  if (f.stories === 1) parts.push('max-stories=1')
  else if (f.stories > 1) parts.push(`min-stories=${f.stories}`)
  const base = buildZipOnlyUrl('redfin', f.zip)
  return parts.length === 0 ? base : `${base}/filter/${parts.join(',')}`
}

const REALTOR_STORIES: Record<number, string> = { 1: 'ss', 2: 's2' }

// Realtor.com runs its feature codes together in one segment; g1 to g3 and ss or s2 were read off searches the owner set up by hand.
function realtorFeatures(f: CleanFilters): string {
  return `${f.minGarage > 0 ? `g${f.minGarage}` : ''}${REALTOR_STORIES[f.stories] ?? ''}`
}

function realtorRange(name: string, min: number, max: number): string | null {
  if (min > 0 && max > 0) return `${name}-${min}-${max}`
  if (max > 0) return `${name}-na-${max}`
  if (min > 0) return name === 'beds' ? `${name}-${min}` : `${name}-${min}-na`
  return null
}

function realtorUrl(f: CleanFilters): string {
  const segments: string[] = []
  const types = f.types.map((t) => REALTOR_TYPES[t]).filter((t): t is string => Boolean(t))
  if (types.length > 0) segments.push(`type-${types.join(',')}`)
  const beds = realtorRange('beds', f.minBeds, f.maxBeds)
  if (beds) segments.push(beds)
  if (f.minBaths > 0) segments.push(`baths-${f.minBaths}`)
  const sqft = realtorRange('sqft', f.minSqft, f.maxSqft)
  if (sqft) segments.push(sqft)
  const lot = realtorRange('lot-sqft', f.minLotSqft, 0)
  if (lot) segments.push(lot)
  if (f.minYearBuilt > 0) segments.push(`age-0+${Math.max(0, new Date().getFullYear() - f.minYearBuilt)}`)
  if (f.maxHoa > 0) segments.push(`hoa-${f.maxHoa}`)
  const features = realtorFeatures(f)
  if (features) segments.push(`features-${features}`)
  const price = realtorRange('price', f.minPrice, f.maxPrice)
  if (price) segments.push(price)
  const base = buildZipOnlyUrl('realtor', f.zip)
  return segments.length === 0 ? base : `${base}/${segments.join('/')}`
}

/** Rounds a comfortable price to a clean default for the max price field. */
export function defaultMaxPrice(comfortablePrice: number | null | undefined): number | null {
  if (comfortablePrice === null || comfortablePrice === undefined || !Number.isFinite(comfortablePrice) || comfortablePrice <= 0) return null
  return Math.max(PRICE_STEP, Math.round(comfortablePrice / 5000) * 5000)
}

/** The filters a visitor set that a site's link does not carry, named the way the form names them. */
export function ignoredFilters(filters: HomeSearchFilters): Partial<Record<ListingSite, string[]>> {
  const f = clean(filters)
  const more = [
    [f.minSqft > 0 || f.maxSqft > 0, 'square feet'],
    [f.minLotSqft > 0, 'lot size'],
    [f.minGarage > 0, 'garage'],
    [f.stories > 0, 'stories'],
    [f.minYearBuilt > 0, 'year built'],
    [f.maxHoa > 0, 'HOA'],
  ] as const
  const setMore = (except: string[] = []) => more.filter(([set, label]) => set && !except.includes(label)).map(([, label]) => label)
  const realtor = setMore(['square feet', 'lot size', 'garage', 'year built', 'HOA', ...(REALTOR_STORIES[f.stories] ? ['stories'] : [])])
  const zillow = setMore(['square feet', 'lot size', 'garage', 'year built', 'HOA', ...(f.stories === 1 ? ['stories'] : [])])
  const result: Partial<Record<ListingSite, string[]>> = {}
  if (zillow.length > 0) result.zillow = zillow
  if (realtor.length > 0) result.realtor = realtor
  return result
}
