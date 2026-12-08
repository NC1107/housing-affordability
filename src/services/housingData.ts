import type { HousingDataEntry, HousingStats, DataMeta, WorkLocation } from '../types'
import type { LocalCostTables } from '../shared/dataContract'
import { decodeHousingFile } from '../shared/housingFile'
import { dataUrl } from './dataUrl'
import { withLocalCosts } from './localCosts'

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

/** The local tax and insurance tables, once the housing data has loaded. */
export function getLocalCostTables(): LocalCostTables | undefined {
  return metaCache?.localCosts
}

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

let entriesPromise: Promise<HousingDataEntry[]> | null = null

/** Every ZIP with at least one housing value. */
export function loadAllEntries(): Promise<HousingDataEntry[]> {
  entriesPromise ??= loadDataset().then(({ rows }) =>
    withLocalCosts(rows.filter((row) => row.medianHomeValue !== null || row.medianRent !== null), metaCache?.localCosts),
  )
  return entriesPromise
}

/** Validates a work ZIP against every ZIP that has a centroid, whether or not it has housing values. */
export async function findWorkLocation(zip: string): Promise<WorkLocation | null> {
  const record = (await loadDataset()).byZip.get(zip)
  if (!record) return null
  return { zip, lat: record.lat, lon: record.lon, state: record.state ?? null, name: record.name }
}

