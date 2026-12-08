import type { RushHourFile } from '../../src/shared/rushHour'
import { parseCbsaTitle, type Metro } from './metros'

export interface UrbanArea {
  name: string
  /** Principal cities in the report's naming order. */
  cities: string[]
  states: string[]
  /** Population in thousands. */
  population: number
  tti: number
}

export interface UmrTable {
  year: number
  areas: UrbanArea[]
  /** All 494 areas, as the report's summary rows give it. */
  nationalTti: number
  /** Simple mean of the areas outside the 101 intensively studied ones, which reproduces the report's printed "Remaining Areas Average". */
  remainingTti: number
}

type Row = Array<unknown>

const NAME_SUFFIX = /^(.*\S)\s+([A-Z]{2}(?:-[A-Z]{2})*)$/

/** Splits "Washington DC-VA-MD" into cities and states with the CBSA title parser, which already knows the hyphenated city names. */
export function parseAreaName(name: string): { cities: string[]; states: string[] } {
  const match = NAME_SUFFIX.exec(name.trim())
  if (!match) return { cities: [name.trim()], states: [] }
  const { principalCity, states } = parseCbsaTitle(`${match[1]}, ${match[2]}`)
  const cities = match[1]
    .split('-')
    .map((piece) => piece.trim())
    .filter(Boolean)
  return { cities: cities.length > 0 ? mergeKnownHyphens(cities, principalCity) : [principalCity], states }
}

function mergeKnownHyphens(cities: string[], principalCity: string): string[] {
  if (cities[0] === principalCity || !principalCity.includes('-')) return cities
  const parts = principalCity.split('-').length
  return [principalCity, ...cities.slice(parts)]
}

function toNumber(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

function findColumn(header: Row, label: string): number {
  const index = header.findIndex((cell) => typeof cell === 'string' && cell.trim() === label)
  if (index < 0) throw new Error(`Urban Mobility Report column "${label}" not found`)
  return index
}

/** Reads the latest year of the report's "urban areas" sheet and the national figure from its "summaries" sheet. */
export function parseUmrWorkbook(areaRows: Row[], summaryRows: Row[]): UmrTable {
  const header = areaRows[0] ?? []
  const nameCol = findColumn(header, 'Urban Area')
  const yearCol = findColumn(header, 'Year')
  const groupCol = findColumn(header, 'Area Group')
  const ttiCol = findColumn(header, 'Travel Time Index')
  const popCol = header.findIndex((cell, i) => i > yearCol && cell === 'Population')
  if (popCol < 0) throw new Error('Urban Mobility Report population column not found')

  const dataRows = areaRows.filter((row) => typeof row[nameCol] === 'string' && toNumber(row[yearCol]) !== null)
  const year = Math.max(...dataRows.map((row) => toNumber(row[yearCol])!))
  const areas: UrbanArea[] = []
  let remainingCount = 0
  let remainingSum = 0
  for (const row of dataRows) {
    if (toNumber(row[yearCol]) !== year) continue
    const tti = round2(toNumber(row[ttiCol]) ?? NaN)
    const population = toNumber(row[popCol])
    if (!Number.isFinite(tti) || population === null) continue
    const name = String(row[nameCol]).trim()
    areas.push({ name, ...parseAreaName(name), population, tti })
    if (String(row[groupCol]) !== '101') {
      remainingCount += 1
      remainingSum += tti
    }
  }
  if (areas.length === 0) throw new Error('No urban areas found in the Urban Mobility Report')

  const summaryHeader = summaryRows[0] ?? []
  const summaryNameCol = findColumn(summaryHeader, 'Urban Area')
  const summaryTtiCol = findColumn(summaryHeader, 'Travel Time Index')
  const summaryYearCol = findColumn(summaryHeader, 'Year')
  const national = summaryRows.find((row) => row[summaryNameCol] === '494 Area Average' && toNumber(row[summaryYearCol]) === year)
  const nationalTti = national ? round2(toNumber(national[summaryTtiCol]) ?? NaN) : NaN
  if (!Number.isFinite(nationalTti)) throw new Error('National Travel Time Index not found in the Urban Mobility Report')

  return { year, areas, nationalTti, remainingTti: round2(remainingSum / remainingCount) }
}

const round2 = (value: number) => Math.round(value * 100) / 100

const normalizeCity = (city: string) =>
  city
    .toLowerCase()
    .replace(/\bsaint\b/g, 'st')
    .replace(/^urban /, '')
    .replace(/ city$/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/**
 * The largest urban area in one of the metro's states that shares a city with the metro's title. The largest wins because a
 * metro's smaller principal cities often sit in their own small urbanized area (North Port beside Sarasota-Bradenton).
 */
export function matchUrbanArea(metro: Pick<Metro, 'states' | 'name'>, areas: readonly UrbanArea[]): UrbanArea | null {
  const wanted = new Set(metroCityList(metro.name).map(normalizeCity))
  const shared = areas.filter(
    (area) => area.states.some((state) => metro.states.includes(state)) && area.cities.some((city) => wanted.has(normalizeCity(city))),
  )
  return shared.reduce<UrbanArea | null>((best, area) => (!best || area.population > best.population ? area : best), null)
}

function metroCityList(title: string): string[] {
  const comma = title.lastIndexOf(',')
  return (comma < 0 ? title : title.slice(0, comma)).split(/-|\//).map((piece) => piece.trim()).filter(Boolean)
}

export interface BuildRushHourInput {
  table: UmrTable
  metros: readonly Metro[]
  /** Every ZIP in the data, so a run never bridges a ZIP that belongs to no metro. */
  allZips: readonly string[]
  /** CBSA codes of metropolitan (not micropolitan) areas. */
  metropolitan: ReadonlySet<string>
  edition: string
}

/**
 * Metropolitan areas the report does not list get the report's average for its other areas; micropolitan areas and ZIPs
 * outside any metro are not measured at all, so they carry no adjustment.
 */
export function buildRushHourFile({ table, metros, allZips, metropolitan, edition }: BuildRushHourInput): RushHourFile {
  const areas: RushHourFile['areas'] = [['Other urban areas, report average', table.remainingTti]]
  const indexByName = new Map<string, number>()
  const zipArea = new Map<number, number>()

  for (const metro of metros) {
    const matched = matchUrbanArea(metro, table.areas)
    let index: number | null = null
    if (matched) {
      index = indexByName.get(matched.name) ?? null
      if (index === null) {
        index = areas.push([matched.name, matched.tti]) - 1
        indexByName.set(matched.name, index)
      }
    } else if (metropolitan.has(metro.cbsaCode)) {
      index = 0
    }
    if (index === null) continue
    for (const zip of metro.zips) zipArea.set(Number(zip), index)
  }

  return { edition, year: table.year, nationalTti: table.nationalTti, remainingTti: table.remainingTti, areas, runs: toRuns(zipArea, allZips) }
}

function toRuns(zipArea: ReadonlyMap<number, number>, allZips: readonly string[]): RushHourFile['runs'] {
  const runs: RushHourFile['runs'] = []
  let open: RushHourFile['runs'][number] | null = null
  for (const zip of allZips.map(Number).sort((a, b) => a - b)) {
    const index = zipArea.get(zip)
    if (index === undefined) {
      open = null
    } else if (open && open[2] === index) {
      open[1] = zip
    } else {
      open = [zip, zip, index]
      runs.push(open)
    }
  }
  return runs
}
