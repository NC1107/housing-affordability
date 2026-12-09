import { RUSH_HOUR_KEY, urbanAreaOfZip, type RushHourFile } from '../shared/rushHour'
import { COMMUTE_STEP, MAX_COMMUTE_MINUTES } from './commute'
import { dataUrl } from './dataUrl'

/**
 * How much slower our OpenStreetMap routes are than a mapping app's no-traffic time. Our 90210 to 90012 route takes 41 minutes
 * against about 25 to 30 in an app and 77494 to 77002 takes 50 against about 35, a ratio of 1.37 to 1.64 that centres near 1.45.
 * Published comparisons are thin: one forum report has Valhalla at 35 minutes where Google says 28 (1.25) and other OSM engines
 * running faster than Valhalla on the same trip. The 1.4 stays because it sits inside that range and matches the reference trips.
 */
export const RUSH_HOUR_BIAS = 1.4

export const RUSH_HOUR_LABEL = 'Rush hour'
export const OFF_PEAK_LABEL = 'Off-peak'

export const RUSH_HOUR_DISCLAIMER =
  "Off-peak is our route time divided by how much slower our routes run than a mapping app's no-traffic time. Rush hour multiplies that by the Texas A&M Urban Mobility Report's rush-hour index for the work area. Both are estimates."

export interface RushHourEstimate {
  /** Published Travel Time Index for the work ZIP's urban area, or null where the report measures none. */
  tti: number | null
  areaName: string | null
}

export type RushHourLookup = { status: 'ready'; estimate: RushHourEstimate } | { status: 'unavailable' }

/** The precomputed route times stop here, so any estimate that needs a longer route is missing from the data. */
export const ROUTE_DATA_MINUTES = 60

/** The longest slider value whose drives the route data fully covers: off-peak 40, and rush hour up to 60 where the index is 1.4 or more. */
export function maxDriveMinutes(rushHour: boolean, tti: number | null): number {
  const index = rushHour && tti !== null && Number.isFinite(tti) ? Math.max(1, tti) : 1
  const covered = (ROUTE_DATA_MINUTES / RUSH_HOUR_BIAS) * index + 1e-9
  return Math.min(MAX_COMMUTE_MINUTES, Math.floor(covered / COMMUTE_STEP) * COMMUTE_STEP)
}

export function offPeakMinutes(routeMinutes: number): number {
  return Math.round(routeMinutes / RUSH_HOUR_BIAS)
}

/** Rounds from the route time, not from the rounded off-peak time, so the two estimates never share a rounding error. */
export function rushMinutes(routeMinutes: number, tti: number | null): number {
  const index = tti !== null && Number.isFinite(tti) ? Math.max(1, tti) : 1
  return Math.round((routeMinutes / RUSH_HOUR_BIAS) * index)
}

/** Labels a drive time in a list or table; both estimates are derived, so both say "about". */
export function formatDrive(minutes: number): string {
  return minutes === 0 ? 'Work ZIP' : `about ${minutes} min`
}

/** A null tti means no index applies, which makes rush hour equal off-peak. */
export function estimatedTimes(routeTimes: Readonly<Record<string, number>>, rushHour: boolean, tti: number | null): Record<string, number> {
  return Object.fromEntries(
    Object.entries(routeTimes).map(([zip, minutes]) => [zip, rushHour ? rushMinutes(minutes, tti) : offPeakMinutes(minutes)]),
  )
}

export interface DriveEstimates {
  offPeak: number
  /** Null while the index is not available, so only the off-peak time can be shown. */
  rush: number | null
}

export function driveEstimates(routeMinutes: number | undefined, estimate: RushHourEstimate | null): DriveEstimates | null {
  if (routeMinutes === undefined) return null
  return { offPeak: offPeakMinutes(routeMinutes), rush: estimate ? rushMinutes(routeMinutes, estimate.tti) : null }
}

export function estimateForZip(file: RushHourFile, workZip: string): RushHourEstimate {
  const area = urbanAreaOfZip(file, workZip)
  return { tti: area?.tti ?? null, areaName: area?.name ?? null }
}

let filePromise: Promise<RushHourFile | null> | null = null

async function fetchRushHourFile(): Promise<RushHourFile | null> {
  const res = await fetch(dataUrl(RUSH_HOUR_KEY))
  if (!res.ok) throw new Error(`Unexpected ${res.status} for the rush hour file`)
  const body: unknown = await res.json()
  const file = body as Partial<RushHourFile> | null
  return file && Array.isArray(file.areas) && Array.isArray(file.runs) ? (file as RushHourFile) : null
}

export function clearRushHourCache(): void {
  filePromise = null
}

/** A network failure is not cached, so asking again can succeed. */
export async function lookupRushHour(workZip: string): Promise<RushHourLookup> {
  filePromise ??= fetchRushHourFile().catch((error) => {
    filePromise = null
    throw error
  })
  try {
    const file = await filePromise
    return file ? { status: 'ready', estimate: estimateForZip(file, workZip) } : { status: 'unavailable' }
  } catch {
    return { status: 'unavailable' }
  }
}
