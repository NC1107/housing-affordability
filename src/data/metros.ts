import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { STATE_CODES, type StateCode } from '../services/tax'
import { DEFAULT_COMMUTE_MINUTES } from '../services/commute'
import { encodeShareState } from '../utils/urlState'
import { METRO_DEFAULTS, median, nearestMetros, summarizeMetro, type MetroSummary, type MetroZip } from '../services/metro'

/**
 * The 20 largest metropolitan statistical areas by July 1, 2023 population, from the Census Bureau
 * Vintage 2023 estimates (CBSA-EST2023-ALLDATA), which use the same 2023 delineation as metros.json.
 */
export const TOP_METRO_CBSA_CODES = [
  '35620', '31080', '16980', '19100', '26420', '12060', '47900', '37980', '33100', '38060',
  '14460', '40140', '41860', '19820', '42660', '33460', '45300', '41740', '19740', '12580',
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
  neighbors: Array<{ slug: string; label: string }>
}

interface HousingRecord {
  name?: string
  medianHomeValue: number | null
  medianRent: number | null
}

interface CentroidFile {
  features: Array<{ properties: { ZCTA5CE20: string }; geometry: { coordinates: [number, number] } }>
}

function readPublicJson<T>(file: string): T {
  return JSON.parse(readFileSync(join(process.cwd(), 'public', 'data', file), 'utf8')) as T
}

function asStateCode(code: string | undefined): StateCode {
  if (code && (STATE_CODES as readonly string[]).includes(code)) return code as StateCode
  throw new Error(`Unsupported state code for metro page: ${code}`)
}

let cache: MetroPage[] | null = null

/** The metro pages, computed once per build from the generated data files. */
export function loadMetroPages(): MetroPage[] {
  if (cache) return cache

  const metros = readPublicJson<MetroFileEntry[]>('metros.json')
  const housing = readPublicJson<Record<string, HousingRecord>>('housing-data.json')
  const centroids = new Map(
    readPublicJson<CentroidFile>('zip-centroids.json').features.map((f) => [f.properties.ZCTA5CE20, f.geometry.coordinates] as const),
  )

  const located = TOP_METRO_CBSA_CODES.map((code) => {
    const metro = metros.find((m) => m.cbsaCode === code)
    if (!metro) throw new Error(`CBSA ${code} is missing from metros.json; run npm run build-metros`)
    const zips: MetroZip[] = metro.zips
      .filter((zip) => housing[zip] && (housing[zip].medianHomeValue !== null || housing[zip].medianRent !== null))
      .map((zip) => ({ zip, name: housing[zip].name, medianHomeValue: housing[zip].medianHomeValue, medianRent: housing[zip].medianRent }))
    const lons = zips.map((z) => centroids.get(z.zip)?.[0]).filter((v): v is number => v !== undefined)
    const lats = zips.map((z) => centroids.get(z.zip)?.[1]).filter((v): v is number => v !== undefined)
    return { metro, zips, lat: median(lats) ?? 0, lon: median(lons) ?? 0 }
  })

  const pages = located.map(({ metro, zips }): MetroPage => {
    const state = asStateCode(metro.states[0])
    return {
      cbsaCode: metro.cbsaCode,
      slug: metro.slug,
      title: metro.name,
      principalCity: metro.principalCity,
      label: `${metro.principalCity} metro`,
      state,
      states: metro.states,
      summary: summarizeMetro(zips, state),
      neighbors: [],
    }
  })

  const geo = located.map(({ metro, lat, lon }) => ({ slug: metro.slug, lat, lon }))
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
    downPaymentPct: METRO_DEFAULTS.downPaymentPct,
    interestRate: METRO_DEFAULTS.interestRate,
    loanTermYears: 30,
    monthlyDebts: 0,
    workZip: null,
    commuteMinutes: DEFAULT_COMMUTE_MINUTES,
    view: 'state',
    state: page.state,
    zip: null,
  })
  return `/?${query}`
}

/** The lowest tested income at which at least one ZIP is comfortable to buy, else the highest tested. */
export function suggestedIncome(page: Pick<MetroPage, 'summary'>): number {
  const incomes = page.summary.incomes
  return (incomes.find((row) => row.buy.affordable > 0) ?? incomes[incomes.length - 1]).income
}
