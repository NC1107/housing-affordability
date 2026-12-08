import type { CommuteMeta, CommuteShard } from '../types'

export const MIN_COMMUTE_MINUTES = 10
export const MAX_COMMUTE_MINUTES = 60
export const DEFAULT_COMMUTE_MINUTES = 45
export const COMMUTE_STEP = 5

export type CommuteLookup =
  | { status: 'ready'; times: Record<string, number> }
  | { status: 'unavailable' }
  | { status: 'no-work-zip' }
  | { status: 'error' }

const shardCache = new Map<string, Promise<CommuteShard | null>>()
let metaPromise: Promise<CommuteMeta | null> | null = null

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function shardKey(zip: string): string {
  return zip.slice(0, 3)
}

async function fetchJson<T>(url: string): Promise<T | null> {
  const res = await fetch(url)
  if (res.status === 404) return null
  if (!res.ok) throw new Error(`Unexpected ${res.status} for ${url}`)
  try {
    return (await res.json()) as T
  } catch {
    return null
  }
}

/** Fetches a shard once. A missing shard resolves to null; network failures reject and are not cached. */
export function loadCommuteShard(workZip: string): Promise<CommuteShard | null> {
  const key = shardKey(workZip)
  let pending = shardCache.get(key)
  if (!pending) {
    pending = fetchJson<CommuteShard>(`${import.meta.env.BASE_URL}data/commute/${key}.json`)
    shardCache.set(key, pending)
    pending.catch(() => shardCache.delete(key))
  }
  return pending
}

export function loadCommuteMeta(): Promise<CommuteMeta | null> {
  // A missing file is an answer worth keeping; a network failure is not, so a later call asks again.
  metaPromise ??= fetchJson<CommuteMeta>(`${import.meta.env.BASE_URL}data/commute/meta.json`).catch(() => {
    metaPromise = null
    return null
  })
  return metaPromise
}

export function clearCommuteCache(): void {
  shardCache.clear()
  metaPromise = null
}

export async function lookupCommuteTimes(workZip: string): Promise<CommuteLookup> {
  try {
    const shard = await loadCommuteShard(workZip)
    if (!isRecord(shard)) return { status: 'unavailable' }
    const times = shard[workZip]
    if (!times) return { status: 'no-work-zip' }
    if (!isRecord(times)) return { status: 'unavailable' }
    return { status: 'ready', times: { ...times, [workZip]: 0 } }
  } catch {
    return { status: 'error' }
  }
}

export function reachableZips(times: Record<string, number>, maxMinutes: number): Set<string> {
  const reachable = new Set<string>()
  for (const [zip, minutes] of Object.entries(times)) {
    if (Number.isFinite(minutes) && minutes <= maxMinutes) reachable.add(zip)
  }
  return reachable
}

export function clampCommuteMinutes(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_COMMUTE_MINUTES
  const stepped = Math.round(value / COMMUTE_STEP) * COMMUTE_STEP
  return Math.min(MAX_COMMUTE_MINUTES, Math.max(MIN_COMMUTE_MINUTES, stepped))
}

export const COMMUTE_LABEL = 'Estimated drive time'

/** Our routes run about 1.4 times a mapping app's no-traffic time (see RUSH_HOUR_BIAS), which is already close to a typical rush hour drive. */
export const COMMUTE_DISCLAIMER = "Estimated from OpenStreetMap routing without traffic data. Times run longer than mapping apps' no-traffic estimates, often close to a typical rush hour drive."


export function describeCommuteLookup(lookup: CommuteLookup, workZip: string): string | null {
  switch (lookup.status) {
    case 'unavailable':
      return `Commute times are not available for work ZIP ${workZip} yet. The rest of the map still works.`
    case 'no-work-zip':
      return `We have no commute times from ${workZip} yet. Try a nearby work ZIP.`
    case 'error':
      return 'Could not load commute times. Check your connection and try again.'
    default:
      return null
  }
}
