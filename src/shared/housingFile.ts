import {
  HOUSING_NATIONAL_KEY,
  HOUSING_SEARCH_KEY,
  HOUSING_TIERS_KEY,
  HPI_LEVELS,
  OTHER_SHARD,
  housingShardKey,
  type DataMeta,
  type HousingRecord,
  type HpiLevel,
  type SearchRecord,
  type TierRecord,
} from './dataContract'
import { computeAreaStats, type AreaStats } from './housingStats'

export const HOUSING_FILE_VERSION = 5

const NONE = -1
const COORDINATE_SCALE = 10_000

/**
 * Columnar housing data for one state, with one entry per ZIP in every column. States and HPI levels
 * are indexes into the dictionaries (-1 for none). ZIPs, place names and coordinates are stored as
 * deltas from the previous row: names are dictionary indexes in first-use order, so most deltas are 1,
 * and coordinates are integers in units of 1e-4 degrees. Unknown numbers and missing names are null.
 */
export interface StateFile {
  version: typeof HOUSING_FILE_VERSION
  states: string[]
  names: string[]
  hpiLevels: HpiLevel[]
  /** Local income tax ids that ZIPs in this file fall under. */
  localTaxes: string[]
  zipDeltas: number[]
  state: number[]
  nameDeltas: Array<number | null>
  latDeltas: number[]
  lonDeltas: number[]
  medianHomeValue: Array<number | null>
  medianRent: Array<number | null>
  medianHouseholdIncome: Array<number | null>
  appreciation5yr: Array<number | null>
  hpiLevel: number[]
  /** Property tax rate in hundredths of a percent. */
  propertyTaxBps: Array<number | null>
  quality: number[]
  /** Index into localTaxes, or -1 for a ZIP with no local income tax. */
  localTax: number[]
}

/** The columns the national tier counts and state ranking read, for every ZIP that has a home value or a rent. */
export interface TierFile {
  version: typeof HOUSING_FILE_VERSION
  states: string[]
  zipDeltas: number[]
  state: number[]
  medianHomeValue: Array<number | null>
  medianRent: Array<number | null>
  propertyTaxBps: Array<number | null>
  quality: number[]
}

/** Place names for every ZIP with a value, loaded only when the search box is used. */
export interface SearchFile {
  version: typeof HOUSING_FILE_VERSION
  states: string[]
  names: string[]
  zipDeltas: number[]
  state: number[]
  nameDeltas: Array<number | null>
}

export interface StateSummary {
  code: string
  /** ZIPs in the state's file, with or without values. */
  zipCount: number
  /** [west, south, east, north]; a state that crosses the antimeridian is expressed with longitudes below -180. */
  bounds: [number, number, number, number]
}

/**
 * What every visit needs: the data vintages and cost tables, the figures the national view shows without
 * any income, and where each ZIP lives so the right state file can be fetched. zipRuns holds
 * (start ZIP delta, state index) pairs for consecutive ZIP ranges that share a state.
 */
export interface NationalFile {
  version: typeof HOUSING_FILE_VERSION
  meta: DataMeta
  states: StateSummary[]
  zipRuns: number[]
  stats: AreaStats
}

export interface HousingFileSet {
  /** Every file to write, keyed by data manifest key. */
  files: Record<string, unknown>
}

const STATE_COLUMNS = [
  'zipDeltas', 'state', 'nameDeltas', 'latDeltas', 'lonDeltas', 'medianHomeValue', 'medianRent',
  'medianHouseholdIncome', 'appreciation5yr', 'hpiLevel', 'propertyTaxBps', 'quality', 'localTax',
] as const

class Dictionary {
  readonly values: string[] = []
  private readonly positions = new Map<string, number>()

  indexOf(value: string | undefined): number {
    if (value === undefined) return NONE
    let position = this.positions.get(value)
    if (position === undefined) {
      position = this.values.length
      this.values.push(value)
      this.positions.set(value, position)
    }
    return position
  }
}

function toUnits(degrees: number): number {
  return Math.round(degrees * COORDINATE_SCALE)
}

function sortedByZip<T extends { zip: string }>(records: readonly T[]): T[] {
  const sorted = [...records].sort((a, b) => a.zip.localeCompare(b.zip))
  let previous = ''
  for (const { zip } of sorted) {
    if (!/^\d{5}$/.test(zip) || zip === previous) throw new Error(`Invalid or duplicate ZIP in housing records: ${zip}`)
    previous = zip
  }
  return sorted
}

function hasValue(record: { medianHomeValue: number | null; medianRent: number | null }): boolean {
  return record.medianHomeValue !== null || record.medianRent !== null
}

export function encodeStateFile(records: readonly HousingRecord[]): StateFile {
  const sorted = sortedByZip(records)
  const states = new Dictionary()
  const names = new Dictionary()
  const levels = new Dictionary()
  const localTaxes = new Dictionary()
  const file: StateFile = {
    version: HOUSING_FILE_VERSION,
    states: states.values,
    names: names.values,
    hpiLevels: levels.values as HpiLevel[],
    localTaxes: localTaxes.values,
    zipDeltas: [],
    state: [],
    nameDeltas: [],
    latDeltas: [],
    lonDeltas: [],
    medianHomeValue: [],
    medianRent: [],
    medianHouseholdIncome: [],
    appreciation5yr: [],
    hpiLevel: [],
    propertyTaxBps: [],
    quality: [],
    localTax: [],
  }

  let previous = 0
  let previousName = 0
  let previousLat = 0
  let previousLon = 0
  for (const record of sorted) {
    const zip = Number(record.zip)
    file.zipDeltas.push(zip - previous)
    previous = zip
    file.state.push(states.indexOf(record.state))
    const name = names.indexOf(record.name)
    file.nameDeltas.push(name === NONE ? null : name - previousName)
    if (name !== NONE) previousName = name
    const lat = toUnits(record.lat)
    const lon = toUnits(record.lon)
    file.latDeltas.push(lat - previousLat)
    file.lonDeltas.push(lon - previousLon)
    previousLat = lat
    previousLon = lon
    file.medianHomeValue.push(record.medianHomeValue)
    file.medianRent.push(record.medianRent)
    file.medianHouseholdIncome.push(record.medianHouseholdIncome ?? null)
    file.appreciation5yr.push(record.appreciation5yr ?? null)
    file.hpiLevel.push(levels.indexOf(record.hpiLevel))
    file.propertyTaxBps.push(basisPoints(record.propertyTaxRate))
    file.quality.push(record.quality ?? 0)
    file.localTax.push(localTaxes.indexOf(record.localTax))
  }
  return file
}

function basisPoints(rate: number | undefined): number | null {
  return rate === undefined ? null : Math.round(rate * 100)
}

function lookup(dictionary: readonly string[], index: number, label: string): string | undefined {
  if (index === NONE) return undefined
  const value = dictionary[index]
  if (value === undefined) throw new Error(`Housing data ${label} index ${index} is out of range`)
  return value
}

function checkVersion(file: { version?: unknown } | null, kind: string): void {
  if (!file || file.version !== HOUSING_FILE_VERSION) {
    throw new Error(`Unsupported ${kind} version: ${file?.version}`)
  }
}

function checkRows(file: object, columns: readonly string[], rows: number, kind: string): void {
  for (const column of columns) {
    if ((file as Record<string, unknown[] | undefined>)[column]?.length !== rows) {
      throw new Error(`${kind} column ${column} does not have ${rows} rows`)
    }
  }
}

export function decodeStateFile(raw: unknown): HousingRecord[] {
  const file = raw as Partial<StateFile> | null
  checkVersion(file, 'housing data')
  const rows = file?.zipDeltas?.length ?? 0
  checkRows(file!, STATE_COLUMNS, rows, 'Housing data')
  const { states = [], names = [], hpiLevels = [], localTaxes = [] } = file!
  for (const level of hpiLevels) {
    if (!HPI_LEVELS.includes(level)) throw new Error(`Unknown HPI level in housing data: ${level}`)
  }
  const columns = file as StateFile

  const records: HousingRecord[] = new Array(rows)
  let zip = 0
  let name = 0
  let lat = 0
  let lon = 0
  for (let i = 0; i < rows; i++) {
    zip += columns.zipDeltas[i]
    lat += columns.latDeltas[i]
    lon += columns.lonDeltas[i]
    const record: HousingRecord = {
      zip: String(zip).padStart(5, '0'),
      lat: lat / COORDINATE_SCALE,
      lon: lon / COORDINATE_SCALE,
      medianHomeValue: columns.medianHomeValue[i],
      medianRent: columns.medianRent[i],
    }
    const state = lookup(states, columns.state[i], 'state')
    if (state !== undefined) record.state = state
    const nameDelta = columns.nameDeltas[i]
    if (nameDelta !== null) {
      name += nameDelta
      record.name = lookup(names, name, 'name')
    }
    const income = columns.medianHouseholdIncome[i]
    if (income !== null) record.medianHouseholdIncome = income
    const appreciation = columns.appreciation5yr[i]
    if (appreciation !== null) record.appreciation5yr = appreciation
    const level = lookup(hpiLevels, columns.hpiLevel[i], 'hpiLevel')
    if (level !== undefined) record.hpiLevel = level as HpiLevel
    const taxBps = columns.propertyTaxBps[i]
    if (taxBps !== null) record.propertyTaxRate = taxBps / 100
    if (columns.quality[i] !== 0) record.quality = columns.quality[i]
    const localTax = lookup(localTaxes, columns.localTax[i], 'localTax')
    if (localTax !== undefined) record.localTax = localTax
    records[i] = record
  }
  return records
}

export function encodeTierFile(records: readonly HousingRecord[]): TierFile {
  const sorted = sortedByZip(records.filter(hasValue))
  const states = new Dictionary()
  const file: TierFile = {
    version: HOUSING_FILE_VERSION,
    states: states.values,
    zipDeltas: [],
    state: [],
    medianHomeValue: [],
    medianRent: [],
    propertyTaxBps: [],
    quality: [],
  }
  let previous = 0
  for (const record of sorted) {
    const zip = Number(record.zip)
    file.zipDeltas.push(zip - previous)
    previous = zip
    file.state.push(states.indexOf(record.state))
    file.medianHomeValue.push(record.medianHomeValue)
    file.medianRent.push(record.medianRent)
    file.propertyTaxBps.push(basisPoints(record.propertyTaxRate))
    file.quality.push(record.quality ?? 0)
  }
  return file
}

export function decodeTierFile(raw: unknown): TierRecord[] {
  const file = raw as Partial<TierFile> | null
  checkVersion(file, 'tier data')
  const rows = file?.zipDeltas?.length ?? 0
  checkRows(file!, ['state', 'medianHomeValue', 'medianRent', 'propertyTaxBps', 'quality'], rows, 'Tier data')
  const columns = file as TierFile
  const records: TierRecord[] = new Array(rows)
  let zip = 0
  for (let i = 0; i < rows; i++) {
    zip += columns.zipDeltas[i]
    const record: TierRecord = {
      zip: String(zip).padStart(5, '0'),
      medianHomeValue: columns.medianHomeValue[i],
      medianRent: columns.medianRent[i],
    }
    const state = lookup(columns.states, columns.state[i], 'state')
    if (state !== undefined) record.state = state
    const taxBps = columns.propertyTaxBps[i]
    if (taxBps !== null) record.propertyTaxRate = taxBps / 100
    if (columns.quality[i] !== 0) record.quality = columns.quality[i]
    records[i] = record
  }
  return records
}

export function encodeSearchFile(records: readonly HousingRecord[]): SearchFile {
  const sorted = sortedByZip(records.filter(hasValue))
  const states = new Dictionary()
  const names = new Dictionary()
  const file: SearchFile = { version: HOUSING_FILE_VERSION, states: states.values, names: names.values, zipDeltas: [], state: [], nameDeltas: [] }
  let previous = 0
  let previousName = 0
  for (const record of sorted) {
    const zip = Number(record.zip)
    file.zipDeltas.push(zip - previous)
    previous = zip
    file.state.push(states.indexOf(record.state))
    const name = names.indexOf(record.name)
    file.nameDeltas.push(name === NONE ? null : name - previousName)
    if (name !== NONE) previousName = name
  }
  return file
}

export function decodeSearchFile(raw: unknown): SearchRecord[] {
  const file = raw as Partial<SearchFile> | null
  checkVersion(file, 'search data')
  const rows = file?.zipDeltas?.length ?? 0
  checkRows(file!, ['state', 'nameDeltas'], rows, 'Search data')
  const columns = file as SearchFile
  const records: SearchRecord[] = new Array(rows)
  let zip = 0
  let name = 0
  for (let i = 0; i < rows; i++) {
    zip += columns.zipDeltas[i]
    const record: SearchRecord = { zip: String(zip).padStart(5, '0') }
    const state = lookup(columns.states, columns.state[i], 'state')
    if (state !== undefined) record.state = state
    const nameDelta = columns.nameDeltas[i]
    if (nameDelta !== null) {
      name += nameDelta
      record.name = lookup(columns.names, name, 'name')
    }
    records[i] = record
  }
  return records
}

/** The antimeridian-crossing Aleutians would otherwise stretch Alaska across the whole map. */
function boundsOf(records: readonly HousingRecord[]): StateSummary['bounds'] {
  const lons = records.map((r) => r.lon)
  const crossesAntimeridian = Math.max(...lons) - Math.min(...lons) > 180
  const shifted = crossesAntimeridian ? lons.map((lon) => (lon > 0 ? lon - 360 : lon)) : lons
  const lats = records.map((r) => r.lat)
  return [Math.min(...shifted), Math.min(...lats), Math.max(...shifted), Math.max(...lats)]
}

export function encodeNationalFile(meta: DataMeta, records: readonly HousingRecord[]): NationalFile {
  const sorted = sortedByZip(records)
  const byState = new Map<string, HousingRecord[]>()
  for (const record of sorted) {
    if (!record.state) continue
    const group = byState.get(record.state)
    if (group) group.push(record)
    else byState.set(record.state, [record])
  }
  const codes = [...byState.keys()].sort()
  const states: StateSummary[] = codes.map((code) => {
    const group = byState.get(code)!
    return { code, zipCount: group.length, bounds: boundsOf(group) }
  })

  const zipRuns: number[] = []
  let runState: number | undefined
  let previousStart = 0
  for (const record of sorted) {
    const state = record.state ? codes.indexOf(record.state) : NONE
    if (state === runState) continue
    const start = Number(record.zip)
    zipRuns.push(start - previousStart, state)
    previousStart = start
    runState = state
  }
  return { version: HOUSING_FILE_VERSION, meta, states, zipRuns, stats: computeAreaStats(sorted.filter(hasValue)) }
}

/** Resolves a ZIP to the code of the state file that holds it, or null when it precedes every known ZIP. */
export interface ZipRouter {
  stateOf(zip: string): string | null
}

export function decodeNationalFile(raw: unknown): { file: NationalFile; router: ZipRouter } {
  const file = raw as Partial<NationalFile> | null
  checkVersion(file, 'national data')
  if (!file?.meta || !file.states || !file.zipRuns || !file.stats) throw new Error('National data is incomplete')
  const national = file as NationalFile
  const starts: number[] = []
  const codes: string[] = []
  const stateCodes = national.states.map((state) => state.code)
  let start = 0
  for (let i = 0; i < national.zipRuns.length; i += 2) {
    start += national.zipRuns[i]
    starts.push(start)
    const index = national.zipRuns[i + 1]
    codes.push(index === NONE ? OTHER_SHARD : lookup(stateCodes, index, 'state')!)
  }
  const router: ZipRouter = {
    stateOf(zip) {
      if (!/^\d{5}$/.test(zip)) return null
      const target = Number(zip)
      let low = 0
      let high = starts.length - 1
      let found = -1
      while (low <= high) {
        const mid = (low + high) >> 1
        if (starts[mid] <= target) {
          found = mid
          low = mid + 1
        } else high = mid - 1
      }
      return found === NONE ? null : codes[found]
    },
  }
  return { file: national, router }
}

/** Splits the full record list into the national file, the tier and search files, and one file per state. */
export function splitHousingData(meta: DataMeta, records: readonly HousingRecord[]): HousingFileSet {
  const sorted = sortedByZip(records)
  const files: Record<string, unknown> = {
    [HOUSING_NATIONAL_KEY]: encodeNationalFile(meta, sorted),
    [HOUSING_TIERS_KEY]: encodeTierFile(sorted),
    [HOUSING_SEARCH_KEY]: encodeSearchFile(sorted),
  }
  const byShard = new Map<string, HousingRecord[]>()
  for (const record of sorted) {
    const code = record.state ?? OTHER_SHARD
    const group = byShard.get(code)
    if (group) group.push(record)
    else byShard.set(code, [record])
  }
  for (const [code, group] of byShard) files[housingShardKey(code)] = encodeStateFile(group)
  return { files }
}

/** Shard codes a national file implies: every state, plus the shard for ZIPs without one when any exist. */
export function shardCodes(national: NationalFile): string[] {
  const hasOther = national.zipRuns.some((value, i) => i % 2 === 1 && value === NONE)
  return [...national.states.map((s) => s.code), ...(hasOther ? [OTHER_SHARD] : [])]
}

/** Rebuilds the full record list from the national file and every shard, for build-time readers. */
export function joinHousingData(national: NationalFile, shards: ReadonlyMap<string, HousingRecord[]>): HousingRecord[] {
  const records = shardCodes(national).flatMap((code) => {
    const shard = shards.get(code)
    if (!shard) throw new Error(`Housing data shard ${code} is missing`)
    return shard
  })
  return records.sort((a, b) => a.zip.localeCompare(b.zip))
}
