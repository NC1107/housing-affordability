import { HPI_LEVELS, type DataMeta, type HousingRecord, type HpiLevel } from './dataContract'

export const HOUSING_FILE_VERSION = 3

const NONE = -1
const COORDINATE_SCALE = 10_000

/**
 * Columnar housing data with one entry per ZIP in every column. States and HPI levels are
 * indexes into the dictionaries (-1 for none). ZIPs, place names and coordinates are stored
 * as deltas from the previous row: names are dictionary indexes in first-use order, so most
 * deltas are 1, and coordinates are integers in units of 1e-4 degrees. Unknown numbers and
 * missing names are null.
 */
export interface HousingFile {
  version: typeof HOUSING_FILE_VERSION
  meta: DataMeta
  states: string[]
  names: string[]
  hpiLevels: HpiLevel[]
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
}

const ROW_COLUMNS = [
  'zipDeltas', 'state', 'nameDeltas', 'latDeltas', 'lonDeltas', 'medianHomeValue', 'medianRent',
  'medianHouseholdIncome', 'appreciation5yr', 'hpiLevel', 'propertyTaxBps', 'quality',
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

export function encodeHousingFile(meta: DataMeta, records: readonly HousingRecord[]): HousingFile {
  const sorted = [...records].sort((a, b) => a.zip.localeCompare(b.zip))
  const states = new Dictionary()
  const names = new Dictionary()
  const levels = new Dictionary()
  const file: HousingFile = {
    version: HOUSING_FILE_VERSION,
    meta,
    states: states.values,
    names: names.values,
    hpiLevels: levels.values as HpiLevel[],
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
  }

  let previous = -1
  let previousName = 0
  let previousLat = 0
  let previousLon = 0
  for (const record of sorted) {
    const zip = Number(record.zip)
    if (!/^\d{5}$/.test(record.zip) || zip === previous) {
      throw new Error(`Invalid or duplicate ZIP in housing records: ${record.zip}`)
    }
    file.zipDeltas.push(zip - Math.max(previous, 0))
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
    file.propertyTaxBps.push(record.propertyTaxRate === undefined ? null : Math.round(record.propertyTaxRate * 100))
    file.quality.push(record.quality ?? 0)
  }
  return file
}

function lookup(dictionary: readonly string[], index: number, label: string): string | undefined {
  if (index === NONE) return undefined
  const value = dictionary[index]
  if (value === undefined) throw new Error(`Housing data ${label} index ${index} is out of range`)
  return value
}

export function decodeHousingFile(raw: unknown): { meta: DataMeta; records: HousingRecord[] } {
  const file = raw as Partial<HousingFile> | null
  if (!file || file.version !== HOUSING_FILE_VERSION) {
    throw new Error(`Unsupported housing data version: ${file?.version}`)
  }
  const rows = file.zipDeltas?.length ?? 0
  for (const column of ROW_COLUMNS) {
    if (file[column]?.length !== rows) throw new Error(`Housing data column ${column} does not have ${rows} rows`)
  }
  const { states = [], names = [], hpiLevels = [] } = file
  for (const level of hpiLevels) {
    if (!HPI_LEVELS.includes(level)) throw new Error(`Unknown HPI level in housing data: ${level}`)
  }
  const columns = file as HousingFile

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
    records[i] = record
  }
  return { meta: columns.meta, records }
}
