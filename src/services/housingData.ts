import type { HousingDataEntry, SearchEntry, TierEntry, WorkLocation } from '../types'
import {
  HOUSING_NATIONAL_KEY,
  HOUSING_SEARCH_KEY,
  HOUSING_TIERS_KEY,
  housingShardKey,
  type DataMeta,
  type HousingRecord,
  type LocalCostTables,
} from '../shared/dataContract'
import { decodeNationalFile, decodeSearchFile, decodeStateFile, decodeTierFile, type NationalFile, type ZipRouter } from '../shared/housingFile'
import { dataUrl } from './dataUrl'
import { withLocalCosts } from './localCosts'
import { buildPlaceIndex, nearestPoint, type PlaceIndex } from './workInput'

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

export interface NationalData {
  meta: DataMeta
  stats: NationalFile['stats']
  states: NationalFile['states']
  router: ZipRouter
}

/** What has been loaded so far. Each field fills in as the visitor's actions need it. */
export interface HousingSnapshot {
  national: NationalData | null
  /** Every ZIP with a value, carrying only what tier counts need. Null until requested and loaded. */
  tiers: readonly TierEntry[] | null
  /** Every ZIP with a value, by code and place name. Null until the search box is used. */
  search: readonly SearchEntry[] | null
  /** Full entries for each state opened so far, with local costs resolved. */
  shards: ReadonlyMap<string, HousingDataEntry[]>
  /** Keys ("national", "tiers", "search" or a state code) whose file could not be loaded. */
  failed: ReadonlySet<string>
}

const EMPTY: HousingSnapshot = { national: null, tiers: null, search: null, shards: new Map(), failed: new Set() }

let snapshot: HousingSnapshot = EMPTY
const listeners = new Set<() => void>()

function update(patch: Partial<HousingSnapshot>) {
  snapshot = { ...snapshot, ...patch }
  for (const listener of listeners) listener()
}

export const housingStore = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  getSnapshot: (): HousingSnapshot => snapshot,
  /** Forgets everything loaded; tests start each case from a clean store. */
  reset() {
    pending.clear()
    shardRecords.clear()
    snapshot = EMPTY
    for (const listener of listeners) listener()
  },
}

const pending = new Map<string, Promise<void>>()

async function fetchJson(key: string): Promise<unknown> {
  const res = await fetch(dataUrl(key))
  if (!res.ok) throw new Error(`${key} responded ${res.status}`)
  return res.json()
}

/** Runs one load at a time per key and records a failure instead of throwing. A failed key waits for `retryFailedData`. */
function once(key: string, load: () => Promise<void>): Promise<void> {
  const existing = pending.get(key)
  if (existing) return existing
  if (snapshot.failed.has(key)) return Promise.resolve()
  const started = load().catch((error: unknown) => {
    console.warn(`Housing data "${key}" could not be loaded`, error)
    pending.delete(key)
    update({ failed: new Set(snapshot.failed).add(key) })
  })
  pending.set(key, started)
  return started
}

/** Clears every recorded failure and asks for those files again; resolves once they have all settled. */
export async function retryFailedData(): Promise<void> {
  const keys = [...snapshot.failed]
  if (keys.length === 0) return
  update({ failed: new Set() })
  const retries: Promise<void>[] = []
  for (const key of keys) {
    if (key === 'national') retries.push(requestNational())
    else if (key === 'tiers') retries.push(requestTiers())
    else if (key === 'search') retries.push(requestSearch())
    else if (key.startsWith('state:')) retries.push(requestShard(key.slice('state:'.length)))
  }
  await Promise.all(retries)
}

export function requestNational(): Promise<void> {
  return once('national', async () => {
    const { file, router } = decodeNationalFile(await fetchJson(HOUSING_NATIONAL_KEY))
    update({ national: { meta: file.meta, stats: file.stats, states: file.states, router } })
  })
}

/** The cost tables every entry is scored with; without the national file they would silently fall back to a flat rate. */
async function nationalTables(): Promise<LocalCostTables | undefined> {
  await requestNational()
  if (!snapshot.national) throw new Error('The national housing data is unavailable')
  return snapshot.national.meta.localCosts
}

export function requestTiers(): Promise<void> {
  return once('tiers', async () => {
    const [tables, raw] = await Promise.all([nationalTables(), fetchJson(HOUSING_TIERS_KEY)])
    update({ tiers: withLocalCosts(decodeTierFile(raw), tables) })
  })
}

export function requestSearch(): Promise<void> {
  return once('search', async () => {
    update({ search: decodeSearchFile(await fetchJson(HOUSING_SEARCH_KEY)) })
  })
}

/** Every ZIP of a loaded state, including those without values, for validating a typed ZIP. */
const shardRecords = new Map<string, ReadonlyMap<string, HousingRecord>>()

function requestShard(code: string): Promise<void> {
  return once(`state:${code}`, async () => {
    const [tables, raw] = await Promise.all([nationalTables(), fetchJson(housingShardKey(code))])
    const records = decodeStateFile(raw)
    shardRecords.set(code, new Map(records.map((record) => [record.zip, record])))
    const entries = withLocalCosts(records.filter((r) => r.medianHomeValue !== null || r.medianRent !== null), tables)
    update({ shards: new Map(snapshot.shards).set(code, entries) })
  })
}

/** Starts loading each state's file; resolves when all have settled. A state that fails is listed in the snapshot's failed set. */
export async function requestStates(codes: readonly string[]): Promise<void> {
  await Promise.all(codes.map((code) => requestShard(code)))
}

export function stateKey(code: string): string {
  return `state:${code}`
}

/** The local tax and insurance tables, once the national file has loaded. */
export function getLocalCostTables(): LocalCostTables | undefined {
  return snapshot.national?.meta.localCosts
}

let namedFrom: { tiers: readonly TierEntry[]; search: readonly SearchEntry[]; result: TierEntry[] } | null = null

/** The tier entries with their place names, for the summary that names areas. Remembers the last pairing so repeated calls are free. */
export function joinNames(tiers: readonly TierEntry[], search: readonly SearchEntry[]): TierEntry[] {
  if (namedFrom?.tiers === tiers && namedFrom.search === search) return namedFrom.result
  const names = new Map(search.map((entry) => [entry.zip, entry.name]))
  const result = tiers.map((entry) => ({ ...entry, name: names.get(entry.zip) }))
  namedFrom = { tiers, search, result }
  return result
}

/** Validates a work ZIP against every ZIP that has a centroid, whether or not it has housing values. Loads only that ZIP's state file. */
export async function findWorkLocation(zip: string): Promise<WorkLocation | null> {
  await requestNational()
  const code = snapshot.national?.router.stateOf(zip)
  if (!code) return null
  await requestShard(code)
  const record = shardRecords.get(code)?.get(zip)
  if (!record) return null
  return { zip, lat: record.lat, lon: record.lon, state: record.state ?? null, name: record.name }
}

/** Every named place in the search file, indexed for typed city lookups. Built once per loaded search file. */
let placeIndexFrom: { search: readonly SearchEntry[]; index: PlaceIndex } | null = null

export async function loadPlaceIndex(): Promise<PlaceIndex | null> {
  await requestSearch()
  const { search } = snapshot
  if (!search) return null
  if (placeIndexFrom?.search !== search) placeIndexFrom = { search, index: buildPlaceIndex(search) }
  return placeIndexFrom.index
}

/** Positions for the given ZIPs, loading only the state files they live in. A ZIP outside the data is left out. */
export async function locateZips(zips: readonly string[]): Promise<WorkLocation[]> {
  await requestNational()
  const router = snapshot.national?.router
  if (!router) return []
  const codes = new Set<string>()
  for (const zip of zips) {
    const code = router.stateOf(zip)
    if (code) codes.add(code)
  }
  await Promise.all([...codes].map((code) => requestShard(code)))
  const found: WorkLocation[] = []
  for (const zip of zips) {
    const code = router.stateOf(zip)
    const record = code ? shardRecords.get(code)?.get(zip) : undefined
    if (record) found.push({ zip, lat: record.lat, lon: record.lon, state: record.state ?? null, name: record.name })
  }
  return found
}

const NEARBY_PADDING_DEGREES = [0.5, 3]

/** The ZIP centre closest to a point, for an address whose own ZIP is not in the data. Loads just the states around the point. */
export async function nearestWorkLocation(lat: number, lon: number): Promise<WorkLocation | null> {
  await requestNational()
  const states = snapshot.national?.states
  if (!states) return null
  for (const padding of NEARBY_PADDING_DEGREES) {
    const codes = states
      .filter(({ bounds: [west, south, east, north] }) => lat >= south - padding && lat <= north + padding && lon >= west - padding && lon <= east + padding)
      .map((state) => state.code)
    if (codes.length === 0) continue
    await Promise.all(codes.map((code) => requestShard(code)))
    const points = codes.flatMap((code) => [...(shardRecords.get(code)?.values() ?? [])])
    const best = nearestPoint(points, { lat, lon })
    if (best) return { zip: best.zip, lat: best.lat, lon: best.lon, state: best.state ?? null, name: best.name }
  }
  return null
}

/** Whether any data file has failed to load, which is how a lookup that found nothing tells a lost connection from a true miss. */
export const hasFailedData = (): boolean => snapshot.failed.size > 0

/** Where the visitor's current ZIP is, or null when it is unknown. */
export async function locateZip(zip: string | null): Promise<{ lat: number; lon: number } | null> {
  return zip ? findWorkLocation(zip) : null
}

/** The middle of each state's bounding box. Rough, but cheap and good enough to say which state is nearer. */
export async function stateCentres(): Promise<ReadonlyMap<string, { lat: number; lon: number }>> {
  await requestNational()
  const centres = new Map<string, { lat: number; lon: number }>()
  for (const { code, bounds: [west, south, east, north] } of snapshot.national?.states ?? []) {
    centres.set(code, { lat: (south + north) / 2, lon: (west + east) / 2 })
  }
  return centres
}
