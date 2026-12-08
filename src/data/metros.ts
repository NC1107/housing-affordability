import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readHousingData } from './housingFile'
import { resolveLocalCosts } from '../services/localCosts'
import { STATE_CODES, type StateCode } from '../services/tax'
import { DEFAULT_COMMUTE_MINUTES } from '../services/commute'
import { DEFAULT_AFFORDABILITY } from '../services/defaults'
import { encodeShareState } from '../utils/urlState'
import { computeMetroInsights, type MetroInsights } from '../services/metroInsights'
import { METRO_DEFAULTS, median, nearestMetros, summarizeMetro, type MetroSummary, type MetroZip } from '../services/metro'

/**
 * The 50 largest metropolitan statistical areas by July 1, 2023 population, from the Census Bureau
 * Vintage 2023 estimates (CBSA-EST2023-ALLDATA), which use the same 2023 delineation as metros.json.
 */
export const TOP_METRO_CBSA_CODES = [
  '35620', '31080', '16980', '19100', '26420', '12060', '47900', '37980', '33100', '38060',
  '14460', '40140', '41860', '19820', '42660', '33460', '45300', '41740', '19740', '12580',
  '36740', '16740', '41180', '41700', '38900', '12420', '38300', '40900', '29820', '17140',
  '28140', '18140', '17410', '26900', '34980', '41940', '47260', '27260', '39300', '33340',
  '39580', '36420', '31140', '40060', '32820', '41620', '13820', '23420', '24340', '15380',
] as const

export const METRO_POPULATION_SOURCE = {
  name: 'U.S. Census Bureau, Vintage 2023 population estimates for metropolitan statistical areas',
  url: 'https://www.census.gov/data/tables/time-series/demo/popest/2020s-total-metro-and-micro-statistical-areas.html',
}

const NEIGHBOR_COUNT = 3

interface MetroFileEntry {
  cbsaCode: string
  name: string
  slug: string
  principalCity: string
  states: string[]
  zips: string[]
}

export interface MetroPage {
  cbsaCode: string
  slug: string
  /** Census CBSA title, for example "Denver-Aurora-Centennial, CO". */
  title: string
  principalCity: string
  /** Short label for headings, for example "Denver metro". */
  label: string
  state: StateCode
  states: string[]
  summary: MetroSummary
  insights: MetroInsights
  neighbors: Array<{ slug: string; label: string }>
}

function readBuildJson<T>(file: string): T {
  return JSON.parse(readFileSync(join(process.cwd(), 'build-data', file), 'utf8')) as T
}

function asStateCode(code: string | undefined): StateCode {
  if (code && (STATE_CODES as readonly string[]).includes(code)) return code as StateCode
  throw new Error(`Unsupported state code for metro page: ${code}`)
}

/** Census titles that join two names with a slash read badly in a heading. */
function shortCity(city: string): string {
  return city.split('/')[0]
}

let cache: MetroPage[] | null = null

/** The metro pages, computed once per build from the generated data files. */
export function loadMetroPages(): MetroPage[] {
  if (cache) return cache

  const metros = readBuildJson<MetroFileEntry[]>('metros.json')
  const { meta, records } = readHousingData()
  const housing = new Map(records.map((record) => [record.zip, record]))

  const found = TOP_METRO_CBSA_CODES.map((code) => {
    const metro = metros.find((m) => m.cbsaCode === code)
    if (!metro) throw new Error(`CBSA ${code} is missing from metros.json; run npm run build-metros`)
    const withValues = metro.zips.flatMap((zip) => {
      const record = housing.get(zip)
      return record && (record.medianHomeValue !== null || record.medianRent !== null) ? [record] : []
    })
    const zips: MetroZip[] = withValues.map((record) => ({
      zip: record.zip,
      name: record.name,
      medianHomeValue: record.medianHomeValue,
      medianRent: record.medianRent,
      quality: record.quality,
      ...resolveLocalCosts(record, meta.localCosts),
    }))
    const lons = withValues.map((record) => record.lon)
    const lats = withValues.map((record) => record.lat)
    return { metro, zips, lat: median(lats) ?? 0, lon: median(lons) ?? 0 }
  })

  const pages = found.map(({ metro, zips }): MetroPage => {
    const state = asStateCode(metro.states[0])
    return {
      cbsaCode: metro.cbsaCode,
      slug: metro.slug,
      title: metro.name,
      principalCity: metro.principalCity,
      label: `${shortCity(metro.principalCity)} metro`,
      state,
      states: metro.states,
      summary: summarizeMetro(zips, state),
      insights: computeMetroInsights(zips, state),
      neighbors: [],
    }
  })

  const geo = found.map(({ metro, lat, lon }) => ({ slug: metro.slug, lat, lon }))
  for (const page of pages) {
    page.neighbors = nearestMetros(geo, page.slug, NEIGHBOR_COUNT).map((near) => ({
      slug: near.slug,
      label: pages.find((p) => p.slug === near.slug)!.label,
    }))
  }

  cache = pages
  return pages
}

/** Link into the map tool with the metro's state, the metro defaults and an income band prefilled. */
export function toolHref(page: Pick<MetroPage, 'state'>, income: number): string {
  const query = encodeShareState({
    income,
    filingState: page.state,
    filingStatus: 'single',
    tenure: 'buy',
    comfortPct: METRO_DEFAULTS.comfortPct,
    cash: null,
    assumedDownPct: METRO_DEFAULTS.assumedDownPct,
    closingCostPct: DEFAULT_AFFORDABILITY.closingCostPct,
    interestRate: METRO_DEFAULTS.interestRate,
    loanTermYears: 30,
    monthlyDebts: 0,
    currentRent: null,
    frontDtiPct: DEFAULT_AFFORDABILITY.frontDtiPct,
    backDtiPct: DEFAULT_AFFORDABILITY.backDtiPct,
    currentZip: null,
    workZip: null,
    commuteMinutes: DEFAULT_COMMUTE_MINUTES,
    propertyTaxRate: null,
    annualInsurance: null,
    hoaMonthly: 0,
    manualMaxPrice: null,
    monthlySpending: 0,
    includeSpending: false,
    view: 'state',
    state: page.state,
    zip: null,
  })
  return `/#${query}`
}

/** The lowest tested income at which at least one ZIP is comfortable to buy, else the highest tested. */
export function suggestedIncome(page: Pick<MetroPage, 'summary'>): number {
  const incomes = page.summary.incomes
  return (incomes.find((row) => row.buy.affordable > 0) ?? incomes[incomes.length - 1]).income
}
