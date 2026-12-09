/**
 * Precomputes free-flow driving commute times between ZIP code centroids with a Valhalla
 * matrix service, and writes them as static JSON sharded by 3-digit ZIP prefix.
 *
 * Usage: VALHALLA_URL=http://localhost:8002 npm run precompute-commute [-- --force] [-- --only=100,941]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { request } from 'http'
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
const MAX_MINUTES = 85
// The longest 60 minute pair in the previous run spanned 93 km, so 85 minutes should stay under about 131 km; this adds margin.
const SEARCH_RADIUS_KM = 150
// The Geofabrik US extract has no Puerto Rico, Virgin Islands or Pacific territories.
const SKIPPED_PREFIXES = new Set(['006', '007', '008', '009', '969'])

function loadCentroids(): Centroid[] {
  return readHousingData()
    .records.map(({ zip, lat, lon }) => ({ zip, lat, lon }))
    .filter((c) => !SKIPPED_PREFIXES.has(shardKey(c.zip)))
}

class UnconnectedError extends Error {}

interface Snap {
  radius: number
  minRoadClass: string
}

// A centroid that snaps onto a service road (airport lanes, parking aisles) makes Valhalla's matrix return no times at all, while a single route still works, so snap to public roads only.
const PUBLIC_ROAD_SNAP: Snap = { radius: 200, minRoadClass: 'residential' }
// Rural centroids often sit off any road and snap to a dead-end lane, which makes a ZIP look unreachable from its neighbours, so a ZIP that comes back isolated is retried against through roads.
const THROUGH_ROAD_SNAP: Snap = { radius: 2000, minRoadClass: 'tertiary' }

function toLocation(c: Centroid, snap: Snap) {
  return { lat: c.lat, lon: c.lon, radius: snap.radius, search_filter: { min_road_class: snap.minRoadClass } }
}

// Valhalla rejects the whole matrix with error 170 or 171 when any location sits on a road network island, so that is not worth retrying.
const UNCONNECTED_CODES = new Set([170, 171])

// fetch gives up after five minutes without response headers, and a matrix towards a work ZIP whose search has to expand far can take longer than that.
function postJson(url: string, body: string): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const req = request(url, { method: 'POST', headers: { 'Content-Type': 'application/json' } }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }))
      res.on('error', reject)
    })
    req.on('error', reject)
    req.on('socket', (socket) => socket.setKeepAlive(true, 30_000))
    req.end(body)
  })
}

async function matrixToWork(homes: Centroid[], work: Centroid, snap: Snap): Promise<(number | null)[]> {
  const body = {
    sources: homes.map((h) => toLocation(h, snap)),
    targets: [toLocation(work, snap)],
    costing: 'auto',
  }
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await postJson(`${VALHALLA_URL}/sources_to_targets`, JSON.stringify(body))
      if (res.status < 200 || res.status >= 300) {
        const code = (() => { try { return JSON.parse(res.text).error_code } catch { return null } })()
        if (UNCONNECTED_CODES.has(code)) throw new UnconnectedError(res.text.slice(0, 200))
        throw new Error(`HTTP ${res.status}: ${res.text.slice(0, 200)}`)
      }
      return parseMatrixTimes(JSON.parse(res.text), homes.length)
    } catch (err) {
      if (err instanceof UnconnectedError || attempt >= 10) throw err
      console.warn(`work ${work.zip}: attempt ${attempt} failed (${(err as Error).message}), retrying`)
      await new Promise((r) => setTimeout(r, Math.min(60_000, 1000 * 2 ** attempt)))
    }
  }
}

// Halving isolates the islanded homes, which count as unreachable, without losing the rest of the batch.
async function reachableTimes(homes: Centroid[], work: Centroid, snap: Snap): Promise<(number | null)[]> {
  try {
    return await matrixToWork(homes, work, snap)
  } catch (err) {
    if (!(err instanceof UnconnectedError)) throw err
    if (homes.length === 1) return [null]
    const mid = Math.ceil(homes.length / 2)
    return [...(await reachableTimes(homes.slice(0, mid), work, snap)), ...(await reachableTimes(homes.slice(mid), work, snap))]
  }
}

async function commuteForWorkZip(work: Centroid, all: Centroid[]): Promise<Record<string, number>> {
  const reachable = await reachableWithin(work, all, PUBLIC_ROAD_SNAP)
  if (Object.keys(reachable).length > 1 || candidateHomes(work, all, SEARCH_RADIUS_KM).length === 0) return reachable
  return reachableWithin(work, all, THROUGH_ROAD_SNAP)
}

async function reachableWithin(work: Centroid, all: Centroid[], snap: Snap): Promise<Record<string, number>> {
  const homes = candidateHomes(work, all, SEARCH_RADIUS_KM)
  const reachable: Record<string, number> = {}
  for (const batch of chunk(homes, MAX_PAIRS)) {
    const seconds = await reachableTimes(batch, work, snap)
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

async function retryIsolated(centroids: Centroid[]) {
  const byZip = new Map(centroids.map((c) => [c.zip, c]))
  let retried = 0
  let fixed = 0
  for (const file of [...new Set(centroids.map((c) => `${shardKey(c.zip)}.json`))].sort()) {
    const outPath = join(OUT_DIR, file)
    if (!existsSync(outPath)) continue
    const shard: CommuteShard = JSON.parse(readFileSync(outPath, 'utf8'))
    const isolated = Object.keys(shard).filter((zip) => Object.keys(shard[zip]).length <= 1 && byZip.has(zip))
    if (isolated.length === 0) continue
    await runPool(isolated, CONCURRENCY, async (zip) => {
      shard[zip] = await commuteForWorkZip(byZip.get(zip)!, centroids)
      retried++
      if (Object.keys(shard[zip]).length > 1) fixed++
    })
    writeFileSync(outPath, JSON.stringify(shard))
    console.log(`${file}: retried ${isolated.length} (${fixed}/${retried} reconnected so far)`)
  }
}

async function main() {
  if (process.argv.includes('--retry-isolated')) return retryIsolated(loadCentroids())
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
