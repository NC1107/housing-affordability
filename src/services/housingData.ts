import type { HpiLevel, HousingDataEntry, HousingStats, DataMeta, WorkLocation } from '../types'

interface ZipRecord {
  name?: string
  state?: string
  medianHomeValue: number | null
  medianRent: number | null
  medianHouseholdIncome?: number | null
  appreciation5yr?: number | null
  hpiLevel?: HpiLevel
}

interface RawHousingData {
  [zip: string]: ZipRecord
}

interface ZipCentroid {
  type: 'FeatureCollection'
  features: Array<{
    type: 'Feature'
    properties: { ZCTA5CE20: string }
    geometry: { type: 'Point'; coordinates: [number, number] }
  }>
}

const zctaCache = new Map<string, GeoJSON.FeatureCollection>()

export async function loadZctaBoundaries(stateCode: string): Promise<GeoJSON.FeatureCollection | null> {
  if (zctaCache.has(stateCode)) return zctaCache.get(stateCode)!
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}data/zcta/${stateCode}.json`)
    if (!res.ok) return null
    const geojson = await res.json() as GeoJSON.FeatureCollection
    zctaCache.set(stateCode, geojson)
    return geojson
  } catch {
    return null
  }
}

let metaCache: DataMeta | null = null
let housingDataPromise: Promise<RawHousingData> | null = null
let centroidPromise: Promise<ZipCentroid> | null = null

async function loadHousingData(): Promise<RawHousingData> {
  if (!housingDataPromise) {
    housingDataPromise = (async () => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}data/housing-data.json`)
        if (!res.ok) throw new Error('Housing data not found')
        const raw = await res.json()
        if (raw._meta) {
          metaCache = raw._meta as DataMeta
          delete raw._meta
        }
        return raw as RawHousingData
      } catch {
        console.warn('Housing data not available. Run: npm run fetch-data')
        return {} as RawHousingData
      }
    })()
  }
  return housingDataPromise
}

async function loadCentroids(): Promise<ZipCentroid> {
  if (!centroidPromise) {
    centroidPromise = (async () => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}data/zip-centroids.json`)
        if (!res.ok) throw new Error('Centroid data not found')
        return await res.json() as ZipCentroid
      } catch {
        console.warn('ZIP centroid data not available. Run: npm run fetch-data')
        return { type: 'FeatureCollection' as const, features: [] }
      }
    })()
  }
  return centroidPromise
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
let centroidMapPromise: Promise<Map<string, { lat: number; lon: number }>> | null = null

function loadCentroidMap() {
  centroidMapPromise ??= loadCentroids().then((centroids) => {
    const map = new Map<string, { lat: number; lon: number }>()
    for (const f of centroids.features) {
      const [lon, lat] = f.geometry.coordinates
      map.set(f.properties.ZCTA5CE20, { lat, lon })
    }
    return map
  })
  return centroidMapPromise
}

/** Every ZIP that has a centroid and at least one housing value. */
export function loadAllEntries(): Promise<HousingDataEntry[]> {
  entriesPromise ??= Promise.all([loadHousingData(), loadCentroidMap()]).then(([housingData, centroids]) => {
    const entries: HousingDataEntry[] = []
    for (const [zip, data] of Object.entries(housingData)) {
      const coords = centroids.get(zip)
      if (!coords || (data.medianHomeValue === null && data.medianRent === null)) continue
      entries.push({ zip, ...data, lat: coords.lat, lon: coords.lon })
    }
    return entries
  })
  return entriesPromise
}

/** Validates a work ZIP against the ZIP centroid data. */
export async function findWorkLocation(zip: string): Promise<WorkLocation | null> {
  const [centroids, housingData] = await Promise.all([loadCentroidMap(), loadHousingData()])
  const coords = centroids.get(zip)
  if (!coords) return null
  const record = housingData[zip]
  return { zip, lat: coords.lat, lon: coords.lon, state: record?.state ?? null, name: record?.name }
}
