/**
 * Precomputes free-flow driving commute times between ZIP code centroids with a Valhalla
 * matrix service, and writes them as static JSON sharded by 3-digit ZIP prefix.
 *
 * Usage: VALHALLA_URL=http://localhost:8002 npm run precompute-commute [-- --force] [-- --only=100,941]
 */
import { existsSync, mkdirSync, writeFileSync } from 'fs'
import { join } from 'path'
import { readHousingData } from '../../src/data/housingFile'
import type { CommuteShard } from '../../src/shared/dataContract'
import {
  type Centroid,
  candidateHomes,
  chunk,
  parseMatrixTimes,
  shardKey,
} from './lib'

const ROOT = join(import.meta.dirname, '..', '..')
const OUT_DIR = join(ROOT, 'public', 'data', 'commute')

const VALHALLA_URL = process.env.VALHALLA_URL ?? 'http://localhost:8002'
// Valhalla's default service limit for auto matrices is 2500 location pairs per request.
const MAX_PAIRS = 2400
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 8)
const MAX_MINUTES = 60
// 60 minutes of free-flow highway driving rarely exceeds this straight-line distance.
const SEARCH_RADIUS_KM = 110
// The Geofabrik US extract has no Puerto Rico, Virgin Islands or Pacific territories.
const SKIPPED_PREFIXES = new Set(['006', '007', '008', '009', '969'])

function loadCentroids(): Centroid[] {
  return readHousingData()
    .records.map(({ zip, lat, lon }) => ({ zip, lat, lon }))
    .filter((c) => !SKIPPED_PREFIXES.has(shardKey(c.zip)))
}

class UnconnectedError extends Error {}

// A centroid that snaps onto a service road (airport lanes, parking aisles) makes Valhalla's matrix return no times at all, while a single route still works, so snap to public roads only.
function toLocation(c: Centroid) {
  return { lat: c.lat, lon: c.lon, radius: 200, search_filter: { min_road_class: 'residential' } }
}

// Valhalla rejects the whole matrix with error 170 or 171 when any location sits on a road network island, so that is not worth retrying.
const UNCONNECTED_CODES = new Set([170, 171])

async function matrixToWork(homes: Centroid[], work: Centroid): Promise<(number | null)[]> {
  const body = {
    sources: homes.map(toLocation),
    targets: [toLocation(work)],
    costing: 'auto',
  }
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`${VALHALLA_URL}/sources_to_targets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) {
        const text = await res.text()
        const code = (() => { try { return JSON.parse(text).error_code } catch { return null } })()
        if (UNCONNECTED_CODES.has(code)) throw new UnconnectedError(text.slice(0, 200))
        throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`)
      }
      return parseMatrixTimes(await res.json(), homes.length)
    } catch (err) {
      if (err instanceof UnconnectedError || attempt >= 4) throw err
      await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt))
    }
  }
}

// Halving isolates the islanded homes, which count as unreachable, without losing the rest of the batch.
async function reachableTimes(homes: Centroid[], work: Centroid): Promise<(number | null)[]> {
  try {
    return await matrixToWork(homes, work)
  } catch (err) {
    if (!(err instanceof UnconnectedError)) throw err
    if (homes.length === 1) return [null]
    const mid = Math.ceil(homes.length / 2)
    return [...(await reachableTimes(homes.slice(0, mid), work)), ...(await reachableTimes(homes.slice(mid), work))]
  }
}

async function commuteForWorkZip(work: Centroid, all: Centroid[]): Promise<Record<string, number>> {
  const homes = candidateHomes(work, all, SEARCH_RADIUS_KM)
  const reachable: Record<string, number> = {}
  for (const batch of chunk(homes, MAX_PAIRS)) {
    const seconds = await reachableTimes(batch, work)
    batch.forEach((home, i) => {
      const s = seconds[i]
      if (s === null) return
      const minutes = Math.round(s / 60)
      if (minutes <= MAX_MINUTES) reachable[home.zip] = minutes
    })
  }
  reachable[work.zip] = 0
  return reachable
}

async function runPool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>) {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await worker(items[next++])
    }),
  )
}

async function main() {
  const force = process.argv.includes('--force')
  const onlyArg = process.argv.find((a) => a.startsWith('--only='))
  const only = onlyArg ? new Set(onlyArg.slice('--only='.length).split(',')) : null

  const centroids = loadCentroids()
  const shards = new Map<string, Centroid[]>()
  for (const c of centroids) {
    const key = shardKey(c.zip)
    if (only && !only.has(key)) continue
    shards.set(key, [...(shards.get(key) ?? []), c])
  }

  mkdirSync(OUT_DIR, { recursive: true })
  const keys = [...shards.keys()].sort()
  const started = Date.now()
  let done = 0

  for (const key of keys) {
    const outPath = join(OUT_DIR, `${key}.json`)
    if (!force && existsSync(outPath)) {
      done++
      continue
    }
    const shard: CommuteShard = {}
    await runPool(shards.get(key)!, CONCURRENCY, async (work) => {
      shard[work.zip] = await commuteForWorkZip(work, centroids)
    })
    const sorted = Object.fromEntries(Object.entries(shard).sort(([a], [b]) => a.localeCompare(b)))
    writeFileSync(outPath, JSON.stringify(sorted))
    done++
    const elapsedMin = (Date.now() - started) / 60000
    console.log(`${key}: ${shards.get(key)!.length} work ZIPs (${done}/${keys.length}, ${elapsedMin.toFixed(1)} min)`)
  }

  // meta.json marks a complete shard set, which a partial --only run is not.
  if (only) return
  writeFileSync(
    join(OUT_DIR, 'meta.json'),
    JSON.stringify({
      mode: 'drive',
      model: 'free-flow',
      maxMinutes: MAX_MINUTES,
      source: 'OpenStreetMap contributors (ODbL), Geofabrik US extract, routed with Valhalla',
      generatedAt: new Date().toISOString(),
    }),
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
