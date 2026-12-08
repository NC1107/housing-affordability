import { isReliable, type HpiLevel } from './dataContract'

/** Levels whose price trend is local enough to show as the ZIP's own appreciation. */
export function showsAppreciation(level: HpiLevel | undefined): boolean {
  return level === 'zip5' || level === 'zip3' || level === 'county'
}

export interface AppreciationSummary {
  median: number
  /** True when every contributing ZIP uses its county trend, which the label then says. */
  countyOnly: boolean
}

/** What the area-details tiles show for an area, without needing the ZIPs themselves. */
export interface AreaStats {
  zipCount: number
  medianHomeValue: number | null
  medianRent: number | null
  minHomeValue: number | null
  maxHomeValue: number | null
  minRent: number | null
  maxRent: number | null
  appreciation: AppreciationSummary | null
}

interface StatsEntry {
  medianHomeValue: number | null
  medianRent: number | null
  appreciation5yr?: number | null
  hpiLevel?: HpiLevel
  quality?: number
}

export function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function extent(values: number[]): [number | null, number | null] {
  if (!values.length) return [null, null]
  return [values.reduce((a, b) => Math.min(a, b), Infinity), values.reduce((a, b) => Math.max(a, b), -Infinity)]
}

export function computeAreaStats(entries: readonly StatsEntry[]): AreaStats {
  const homeValues = entries.map((e) => e.medianHomeValue).filter((v): v is number => v !== null)
  const rents = entries.map((e) => e.medianRent).filter((v): v is number => v !== null)
  const trended = entries.filter((e) => showsAppreciation(e.hpiLevel))
  const appreciationMedian = median(trended.map((e) => e.appreciation5yr).filter((v): v is number => v != null))
  // The range names the cheapest and priciest places, so a low-confidence outlier must not set either end.
  const reliableValues = entries.filter((e) => e.medianHomeValue !== null && isReliable(e.quality, 'value')).map((e) => e.medianHomeValue as number)
  const reliableRents = entries.filter((e) => e.medianRent !== null && isReliable(e.quality, 'rent')).map((e) => e.medianRent as number)
  const [minHomeValue, maxHomeValue] = extent(reliableValues.length ? reliableValues : homeValues)
  const [minRent, maxRent] = extent(reliableRents.length ? reliableRents : rents)
  return {
    zipCount: entries.length,
    medianHomeValue: median(homeValues),
    medianRent: median(rents),
    minHomeValue,
    maxHomeValue,
    minRent,
    maxRent,
    appreciation:
      appreciationMedian === null
        ? null
        : { median: appreciationMedian, countyOnly: new Set(trended.map((e) => e.hpiLevel)).size === 1 && trended[0].hpiLevel === 'county' },
  }
}
