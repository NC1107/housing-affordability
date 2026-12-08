import type { ExpressionSpecification } from 'maplibre-gl'
import type { StateAffordability, ZipMarker, ZipTier } from '../types'

export const TIER_FILL: Record<ZipTier, string> = {
  affordable: '#22c55e',
  stretch: '#fbbf24',
  unaffordable: '#ef4444',
}

export const TIER_LINE: Record<ZipTier, string> = {
  affordable: '#16a34a',
  stretch: '#d97706',
  unaffordable: '#dc2626',
}

export const NO_DATA_FILL = '#f3f4f6'
export const NO_DATA_LINE = '#d1d5db'
export const STATE_NO_DATA_FILL = '#e5e7eb'

const TIERS: ZipTier[] = ['affordable', 'stretch', 'unaffordable']

/** Share of a state's ZIPs that are affordable or stretch, bucketed to the legend colors. */
export function affordabilityColor(pct: number): string {
  if (pct >= 80) return '#15803d'
  if (pct >= 60) return '#22c55e'
  if (pct >= 40) return '#86efac'
  if (pct >= 20) return '#fbbf24'
  if (pct >= 10) return '#f97316'
  return '#dc2626'
}

export function groupZipsByTier(markers: ZipMarker[]): Record<ZipTier, string[]> {
  const groups: Record<ZipTier, string[]> = { affordable: [], stretch: [], unaffordable: [] }
  for (const marker of markers) groups[marker.tier].push(marker.zip)
  return groups
}

/**
 * A `match` on the ZIP property with one branch per non-empty tier.
 * `match` is a hash lookup, so thousands of ZIPs stay cheap per feature.
 */
export function zipTierMatch<T extends string | number>(
  groups: Record<ZipTier, string[]>,
  values: Record<ZipTier, T>,
  fallback: T,
): T | ExpressionSpecification {
  const branches: (string[] | T)[] = []
  for (const tier of TIERS) {
    if (groups[tier].length) branches.push(groups[tier], values[tier])
  }
  if (!branches.length) return fallback
  return ['match', ['get', 'zip'], ...branches, fallback] as unknown as ExpressionSpecification
}

export function zipMembership(zips: string[], inside: boolean): ExpressionSpecification | boolean {
  if (!zips.length) return !inside
  return ['match', ['get', 'zip'], zips, inside, !inside] as unknown as ExpressionSpecification
}

export function stateFillExpression(stateData: StateAffordability[]): ExpressionSpecification | string {
  const byColor = new Map<string, string[]>()
  for (const s of stateData) {
    const color = affordabilityColor(s.pctAffordable)
    byColor.set(color, [...(byColor.get(color) ?? []), s.state])
  }
  if (!byColor.size) return STATE_NO_DATA_FILL
  const branches: (string[] | string)[] = []
  for (const [color, states] of byColor) branches.push(states, color)
  return ['match', ['get', 'STUSPS'], ...branches, STATE_NO_DATA_FILL] as unknown as ExpressionSpecification
}
