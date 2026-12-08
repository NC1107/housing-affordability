/**
 * Downloads the Census 500k ZCTA cartographic boundary shapefile, simplifies it with mapshaper
 * and writes per-state GeoJSON to public/data/zcta/{STATE}.<hash>.json.
 *
 * Usage: npm run build-zcta
 */
import { existsSync, mkdirSync } from 'fs'
import { join } from 'path'
import mapshaper from 'mapshaper'
import { readHousingData } from '../src/data/housingFile'
import { updateManifest, writeFingerprinted } from './lib/dataFiles'
import { downloadBuffer, MB } from './lib/download'
import { hasAcsValues } from './lib/housing-data'
import { extractNamedEntries } from './lib/safeZip'

const CACHE_DIR = join(import.meta.dirname, '.cache')
const BASENAME = 'cb_2020_us_zcta520_500k'
const SHAPEFILE_PARTS = ['shp', 'dbf', 'shx', 'prj', 'cpg'].map((extension) => `${BASENAME}.${extension}`)

const ZCTA_URL = `https://www2.census.gov/geo/tiger/GENZ2020/shp/${BASENAME}.zip`

// keep-shapes stops mapshaper from deleting small ZCTAs outright; about 1.7k would otherwise lose their polygon.
const SIMPLIFY = '15%'
// Four decimals is about 11 m, far below what a state-level map can show.
const COORDINATE_PRECISION = 0.0001

async function ensureShapefile(): Promise<string> {
  const shpPath = join(CACHE_DIR, `${BASENAME}.shp`)
  if (SHAPEFILE_PARTS.every((name) => existsSync(join(CACHE_DIR, name)))) {
    console.log('Using cached extracted shapefile...')
    return shpPath
  }
  console.log('Downloading Census ZCTA shapefile (~64 MB)...')
  const archive = await downloadBuffer(ZCTA_URL, { label: 'Census ZCTA shapefile', maxBytes: 200 * MB, timeoutMs: 900_000 })
  extractNamedEntries(archive, SHAPEFILE_PARTS, CACHE_DIR, { maxEntryBytes: 500 * MB })
  return shpPath
}

async function main() {
  mkdirSync(CACHE_DIR, { recursive: true })
  const shpPath = await ensureShapefile()

  const zipToState = new Map<string, string>()
  for (const record of readHousingData().records) {
    if (record.state && hasAcsValues(record)) zipToState.set(record.zip, record.state)
  }
  console.log(`  Loaded state mapping for ${zipToState.size} ZIPs`)

  console.log(`Simplifying shapefile with mapshaper (${SIMPLIFY} vertex retention)...`)
  const result = await mapshaper.applyCommands(`-i "${shpPath}" -simplify ${SIMPLIFY} keep-shapes -o format=geojson precision=${COORDINATE_PRECISION}`)
  const outputKey = Object.keys(result).find((key) => key.endsWith('.json'))
  if (!outputKey || !result[outputKey]) throw new Error('mapshaper did not produce GeoJSON output')

  const geojson = JSON.parse(result[outputKey].toString()) as GeoJSON.FeatureCollection
  console.log(`  Simplified to ${geojson.features.length} ZCTA features`)

  const stateFeatures = new Map<string, GeoJSON.Feature[]>()
  let unmatched = 0
  let emptyGeometry = 0
  for (const feature of geojson.features) {
    const props = feature.properties as Record<string, string>
    const zip = props.ZCTA5CE20 || props.GEOID20 || props.ZCTA5CE10 || ''
    const state = zipToState.get(zip)
    if (!state) {
      unmatched++
      continue
    }
    if (!feature.geometry) {
      emptyGeometry++
      continue
    }
    const list = stateFeatures.get(state) ?? []
    list.push({ ...feature, properties: { zip } })
    stateFeatures.set(state, list)
  }
  console.log(`  ${unmatched} ZCTAs without housing data skipped, ${emptyGeometry} with empty geometry dropped`)

  const files: Record<string, string> = {}
  let totalBytes = 0
  for (const [state, features] of [...stateFeatures].sort(([a], [b]) => a.localeCompare(b))) {
    const json = JSON.stringify({ type: 'FeatureCollection', features })
    files[`zcta/${state}`] = writeFingerprinted(`zcta/${state}`, json)
    totalBytes += Buffer.byteLength(json)
  }
  updateManifest(files, 'zcta/')

  console.log(`\nWrote ${stateFeatures.size} state files, total ${(totalBytes / MB).toFixed(1)} MB`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
