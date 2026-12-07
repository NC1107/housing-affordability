import pointsWithinPolygon from '@turf/points-within-polygon'
import { featureCollection, point } from '@turf/helpers'
import type { HousingDataEntry, HousingStats, DataMeta, AffordabilityInputs, StateAffordability } from '../types'
import { getAffordabilityTier } from './mortgage'
import { STATE_ABBREVIATIONS } from '../utils/stateNames'

interface ZipRecord {
  name?: string
  state?: string
  medianHomeValue: number | null
  medianRent: number | null
  medianHouseholdIncome?: number | null
  appreciation5yr?: number | null
  hpiAdjusted?: boolean
  fmr?: {
    br0: number | null
    br1: number | null
    br2: number | null
    br3: number | null
    br4: number | null
  }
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

// Use shared state names from utils
const STATE_NAMES = STATE_ABBREVIATIONS

export async function getHousingForIsochrone(
  isochroneGeoJson: GeoJSON.FeatureCollection
): Promise<HousingStats> {
  const [housingData, centroids] = await Promise.all([
    loadHousingData(),
    loadCentroids(),
  ])

  if (!centroids.features.length || !Object.keys(housingData).length) {
    return buildStats([])
  }

  // Build a Turf FeatureCollection of centroid points
  const centroidPoints = featureCollection(
    centroids.features.map((f) =>
      point(f.geometry.coordinates, { ZCTA5CE20: f.properties.ZCTA5CE20 })
    )
  )

  // Find centroids within the isochrone polygon
  const polygon = isochroneGeoJson.features[0]
  const withinPolygon = featureCollection([polygon as GeoJSON.Feature<GeoJSON.Polygon>])
  const matchingPoints = pointsWithinPolygon(centroidPoints, withinPolygon as GeoJSON.FeatureCollection<GeoJSON.Polygon>)

  const entries: HousingDataEntry[] = matchingPoints.features
    .map((f) => {
      const zip = f.properties?.ZCTA5CE20 as string
      const data = housingData[zip]
      const [lon, lat] = f.geometry.coordinates as [number, number]
      return {
        zip,
        name: data?.name,
        state: data?.state,
        lat,
        lon,
        medianHomeValue: data?.medianHomeValue ?? null,
        medianRent: data?.medianRent ?? null,
        medianHouseholdIncome: data?.medianHouseholdIncome,
        appreciation5yr: data?.appreciation5yr,
        hpiAdjusted: data?.hpiAdjusted,
        fmr: data?.fmr,
      }
    })

  return buildStats(entries)
}

/**
 * Get housing data for isochrone with affordability tiers calculated.
 * Combines geographic filtering (isochrone) with affordability calculation.
 * Returns stats and ZIP markers with tier colors for map display.
 */
export async function getAffordableForIsochrone(
  isochroneGeoJson: GeoJSON.FeatureCollection,
  affordability: AffordabilityInputs
): Promise<{ stats: HousingStats; zipMarkers: Array<{ lat: number; lon: number; zip: string; tier: 'affordable' | 'stretch' | 'unaffordable'; medianHomeValue: number | null; medianRent: number | null }> }> {
  // First, get ZIPs within isochrone
  const stats = await getHousingForIsochrone(isochroneGeoJson)

  // Then calculate affordability tiers for each ZIP, filtering out 'unknown'
  const zipMarkers = stats.entries
    .map((entry) => {
      const tier = getAffordabilityTier(entry.medianHomeValue, affordability)
      return {
        zip: entry.zip,
        lat: entry.lat,
        lon: entry.lon,
        tier,
        medianHomeValue: entry.medianHomeValue,
        medianRent: entry.medianRent,
      }
    })
    .filter((marker): marker is { zip: string; lat: number; lon: number; tier: 'affordable' | 'stretch' | 'unaffordable'; medianHomeValue: number | null; medianRent: number | null } =>
      marker.tier !== 'unknown'
    )

  return { stats, zipMarkers }
}

/**
 * Find all affordable ZIPs nationwide (no address needed).
 * Returns state-level affordability stats + individual ZIP entries.
 */
export async function getAffordableNationwide(
  inputs: AffordabilityInputs
): Promise<{ states: StateAffordability[]; allEntries: HousingDataEntry[]; stats: HousingStats }> {
  const [housingData, centroids] = await Promise.all([
    loadHousingData(),
    loadCentroids(),
  ])

  // Build centroid lookup: zip → {lat, lon}
  const centroidMap = new Map<string, { lat: number; lon: number }>()
  for (const f of centroids.features) {
    const [lon, lat] = f.geometry.coordinates
    centroidMap.set(f.properties.ZCTA5CE20, { lat, lon })
  }

  // Build all entries with affordability tier
  const allEntries: HousingDataEntry[] = []
  const stateMap = new Map<string, { entries: HousingDataEntry[]; affordable: number; stretch: number; unaffordable: number; total: number }>()

  for (const [zip, data] of Object.entries(housingData)) {
    const coords = centroidMap.get(zip)
    if (!coords) continue

    const entry: HousingDataEntry = {
      zip,
      name: data.name,
      state: data.state,
      lat: coords.lat,
      lon: coords.lon,
      medianHomeValue: data.medianHomeValue,
      medianRent: data.medianRent,
      medianHouseholdIncome: data.medianHouseholdIncome,
      appreciation5yr: data.appreciation5yr,
      hpiAdjusted: data.hpiAdjusted,
      fmr: data.fmr,
    }

    const tier = getAffordabilityTier(data.medianHomeValue, inputs)
    const stateCode = data.state || 'Unknown'

    if (!stateMap.has(stateCode)) {
      stateMap.set(stateCode, { entries: [], affordable: 0, stretch: 0, unaffordable: 0, total: 0 })
    }
    const stateInfo = stateMap.get(stateCode)!

    if (data.medianHomeValue !== null) {
      stateInfo.total++
      stateInfo.entries.push(entry)  // Always push entry to state
      allEntries.push(entry)  // Always push to allEntries

      if (tier === 'affordable') {
        stateInfo.affordable++
      } else if (tier === 'stretch') {
        stateInfo.stretch++
      } else {
        stateInfo.unaffordable++
      }
    }
  }

  // Build state summaries
  const states: StateAffordability[] = []
  for (const [stateCode, info] of stateMap) {
    if (stateCode === 'Unknown' || info.total === 0) continue
    const homeValues = info.entries.map(e => e.medianHomeValue).filter((v): v is number => v !== null)
    const rents = info.entries.map(e => e.medianRent).filter((v): v is number => v !== null)

    states.push({
      state: stateCode,
      stateName: STATE_NAMES[stateCode] || stateCode,
      totalZips: info.total,
      affordableCount: info.affordable,
      stretchCount: info.stretch,
      unaffordableCount: info.unaffordable,
      pctAffordable: Math.round(((info.affordable + info.stretch) / info.total) * 100),
      medianHomeValue: median(homeValues),
      medianRent: median(rents),
    })
  }

  // Sort by pctAffordable descending
  states.sort((a, b) => b.pctAffordable - a.pctAffordable)

  return {
    states,
    allEntries,
    stats: buildStats(allEntries),
  }
}
