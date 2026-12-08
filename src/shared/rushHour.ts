/** Urban area Travel Time Index per ZIP, built by scripts/build-rush-hour.ts. */
export interface RushHourFile {
  edition: string
  year: number
  nationalTti: number
  /** The fallback for a metropolitan area the report lists no urban area for. */
  remainingTti: number
  /** Index 0 is the shared "other urban areas" entry. */
  areas: Array<[name: string, tti: number]>
  /** Sorted, non-overlapping [firstZip, lastZip, areaIndex]; ZIPs outside every run are rural and get no adjustment. */
  runs: Array<[number, number, number]>
}

export const RUSH_HOUR_KEY = 'rush-hour'

export interface ZipArea {
  name: string
  tti: number
}

/** The urban area a ZIP belongs to, or null for a ZIP the report does not measure. */
export function urbanAreaOfZip(file: RushHourFile, zip: string): ZipArea | null {
  const value = Number(zip)
  if (!Number.isInteger(value)) return null
  let low = 0
  let high = file.runs.length - 1
  while (low <= high) {
    const mid = (low + high) >> 1
    const [first, last, index] = file.runs[mid]
    if (value < first) high = mid - 1
    else if (value > last) low = mid + 1
    else {
      const area = file.areas[index]
      return area ? { name: area[0], tti: area[1] } : null
    }
  }
  return null
}
