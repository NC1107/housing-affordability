import type { HousingDataEntry, HousingStats, DataMeta, AffordabilityInputs, StateAffordability, WorkLocation } from '../types'
import { getEntryTier } from './mortgage'
import { STATE_ABBREVIATIONS } from '../utils/stateNames'
import { decodeHousingFile } from '../shared/housingFile'
import { dataUrl } from './dataUrl'

const zctaCache = new Map<string, GeoJSON.FeatureCollection>()

export async function loadZctaBoundaries(stateCode: string): Promise<GeoJSON.FeatureCollection | null> {
  if (zctaCache.has(stateCode)) return zctaCache.get(stateCode)!
  try {
    const res = await fetch(dataUrl(`zcta/${stateCode}`))
    if (!res.ok) return null
    const geojson = await res.json() as GeoJSON.FeatureCollection
    zctaCache.set(stateCode, geojson)
    return geojson
  } catch {
    return null
  }
}

let metaCache: DataMeta | null = null

interface Dataset {
  rows: HousingDataEntry[]
  byZip: Map<string, HousingDataEntry>
}

const EMPTY_DATASET: Dataset = { rows: [], byZip: new Map() }

let datasetPromise: Promise<Dataset> | null = null

function loadDataset(): Promise<Dataset> {
  datasetPromise ??= (async () => {
    try {
      const res = await fetch(dataUrl('housing-data'))
      if (!res.ok) throw new Error('Housing data not found')
      const { meta, records } = decodeHousingFile(await res.json())
      metaCache = meta
      return { rows: records, byZip: new Map(records.map((record) => [record.zip, record])) }
    } catch {
      console.warn('Housing data not available. Run: npm run fetch-data')
      return EMPTY_DATASET
    }
  })()
  return datasetPromise
}

function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function buildStats(entries: HousingDataEntry[]): HousingStats {
  const homeValues = entries.map((e) => e.medianHomeValue).filter((v): v is number => v !== null)
  const rents = entries.map((e) => e.medianRent).filter((v): v is number => v !== null)

  return {
    zipCount: entries.length,
    medianHomeValue: median(homeValues),
    medianRent: median(rents),
    minHomeValue: homeValues.length ? homeValues.reduce((a, b) => Math.min(a, b), Infinity) : null,
    maxHomeValue: homeValues.length ? homeValues.reduce((a, b) => Math.max(a, b), -Infinity) : null,
    minRent: rents.length ? rents.reduce((a, b) => Math.min(a, b), Infinity) : null,
    maxRent: rents.length ? rents.reduce((a, b) => Math.max(a, b), -Infinity) : null,
    entries,
    meta: metaCache ?? undefined,
  }
}

const STATE_NAMES = STATE_ABBREVIATIONS

let entriesPromise: Promise<HousingDataEntry[]> | null = null

/** Every ZIP with at least one housing value. */
export function loadAllEntries(): Promise<HousingDataEntry[]> {
  entriesPromise ??= loadDataset().then(({ rows }) =>
    rows.filter((row) => row.medianHomeValue !== null || row.medianRent !== null),
  )
  return entriesPromise
}

/** Validates a work ZIP against every ZIP that has a centroid, whether or not it has housing values. */
export async function findWorkLocation(zip: string): Promise<WorkLocation | null> {
  const record = (await loadDataset()).byZip.get(zip)
  if (!record) return null
  return { zip, lat: record.lat, lon: record.lon, state: record.state ?? null, name: record.name }
}

/** Entries that have a value for the chosen tenure. */
function hasTenureValue(entry: HousingDataEntry, inputs: AffordabilityInputs): boolean {
  return (inputs.tenure === 'rent' ? entry.medianRent : entry.medianHomeValue) !== null
}

export function summarizeStates(entries: HousingDataEntry[], inputs: AffordabilityInputs): StateAffordability[] {
  const byState = new Map<string, { entries: HousingDataEntry[]; affordable: number; stretch: number; unaffordable: number }>()

  for (const entry of entries) {
    if (!entry.state || !hasTenureValue(entry, inputs)) continue
    const info = byState.get(entry.state) ?? { entries: [], affordable: 0, stretch: 0, unaffordable: 0 }
    byState.set(entry.state, info)
    info.entries.push(entry)
    const tier = getEntryTier(entry, inputs)
    if (tier === 'affordable') info.affordable++
    else if (tier === 'stretch') info.stretch++
    else info.unaffordable++
  }

  const states: StateAffordability[] = []
  for (const [stateCode, info] of byState) {
    const homeValues = info.entries.map((e) => e.medianHomeValue).filter((v): v is number => v !== null)
    const rents = info.entries.map((e) => e.medianRent).filter((v): v is number => v !== null)
    const total = info.entries.length
    states.push({
      state: stateCode,
      stateName: STATE_NAMES[stateCode] || stateCode,
      totalZips: total,
      affordableCount: info.affordable,
      stretchCount: info.stretch,
      unaffordableCount: info.unaffordable,
      pctAffordable: Math.round(((info.affordable + info.stretch) / total) * 100),
      medianHomeValue: median(homeValues),
      medianRent: median(rents),
    })
  }

  return states.sort((a, b) => b.pctAffordable - a.pctAffordable)
}
