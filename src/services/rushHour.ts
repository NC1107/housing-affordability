import { RUSH_HOUR_KEY, urbanAreaOfZip, type RushHourFile } from '../shared/rushHour'
import { dataUrl } from './dataUrl'

/**
 * How much slower our OpenStreetMap routes are than a mapping app's no-traffic time. Our 90210 to 90012 route takes 41 minutes
 * against about 25 to 30 in an app and 77494 to 77002 takes 50 against about 35, a ratio of 1.37 to 1.64 that centres near 1.45.
 * Rounded down so the estimate leans toward showing more rush hour delay, not less.
 */
export const RUSH_HOUR_BIAS = 1.4

export const RUSH_HOUR_LABEL = 'Rush hour'

export const RUSH_HOUR_DISCLAIMER =
  "Estimate from the Texas A&M Urban Mobility Report's rush-hour index for the work area. Our times already run slower than mapping apps' no-traffic times, so many areas show little or no increase."

export interface RushHourEstimate {
  /** Multiplier on the free-flow minutes, never below 1. */
  factor: number
  /** Published Travel Time Index for the work ZIP's urban area, or null where the report measures none. */
  tti: number | null
  areaName: string | null
}

export type RushHourLookup = { status: 'ready'; estimate: RushHourEstimate } | { status: 'unavailable' }

/** Peak time is the free-flow time times the index, and our times are already the free-flow time times the bias, so the index is divided by the bias. */
export function rushHourFactor(tti: number | null): number {
  if (tti === null || !Number.isFinite(tti)) return 1
  return Math.max(1, Math.round((tti / RUSH_HOUR_BIAS) * 1000) / 1000)
}

export function rushMinutes(minutes: number, factor: number): number {
  return Math.round(minutes * factor)
}

/** Labels a drive time in a list or table; a rush hour time is an estimate, so it says "about". */
export function formatDrive(minutes: number, rushHour: boolean): string {
  if (minutes === 0) return 'Work ZIP'
  return rushHour ? `about ${minutes} min` : `${minutes} min`
}

export function applyRushHour(times: Readonly<Record<string, number>>, factor: number): Record<string, number> {
  if (factor === 1) return { ...times }
  return Object.fromEntries(Object.entries(times).map(([zip, minutes]) => [zip, rushMinutes(minutes, factor)]))
}

export function estimateForZip(file: RushHourFile, workZip: string): RushHourEstimate {
  const area = urbanAreaOfZip(file, workZip)
  return { factor: rushHourFactor(area?.tti ?? null), tti: area?.tti ?? null, areaName: area?.name ?? null }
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
