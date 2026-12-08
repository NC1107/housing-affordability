import type { ExpressionSpecification } from 'maplibre-gl'
import type { ZipMarker, ZipTier } from '../types'

// Tiers differ in lightness as well as hue, so they stay apart under deuteranopia, protanopia and tritanopia.
export const TIER_FILL: Record<ZipTier, string> = {
  affordable: '#2b8cbe',
  stretch: '#f6d04d',
  unaffordable: '#8c1c3e',
}

export const TIER_LINE: Record<ZipTier, string> = {
  affordable: '#1f6f99',
  stretch: '#b8901a',
  unaffordable: '#6b1530',
}

export const NO_DATA_FILL = '#d1d5db'
export const NO_DATA_FILL_OPACITY = 0.3
export const NO_DATA_LINE = '#9ca3af'
export const STATE_NO_DATA_FILL = '#e5e7eb'
export const REACH_LINE = '#60a5fa'
export const FOCUS_LINE = '#111827'
export const SELECTED_LINE = '#1d4ed8'

export const TIER_FILL_OPACITY = 0.55
export const TIER_FILL_OPACITY_COMMUTE = 0.4
export const OUTSIDE_REACH_OPACITY = 0.03

export interface ChoroplethStep {
  min: number
  color: string
  label: string
}

/** Sequential single-hue ramp, ordered from the lowest share to the highest, lightness falling at each step. */
export const CHOROPLETH_STEPS: ChoroplethStep[] = [
  { min: 0, color: '#f7f4b0', label: '0-9%' },
  { min: 10, color: '#bfe3b0', label: '10-19%' },
  { min: 20, color: '#6cc4b4', label: '20-39%' },
  { min: 40, color: '#2f95b5', label: '40-59%' },
  { min: 60, color: '#2a5fa5', label: '60-79%' },
  { min: 80, color: '#1b2f7a', label: '80-100%' },
]

export function affordabilityColor(pct: number): string {
  let color = CHOROPLETH_STEPS[0].color
  for (const step of CHOROPLETH_STEPS) if (pct >= step.min) color = step.color
  return color
}

const tierState = ['string', ['coalesce', ['feature-state', 'tier'], '']] as unknown as ExpressionSpecification
const hasTier = ['!=', tierState, ''] as unknown as ExpressionSpecification
const isReached = ['boolean', ['feature-state', 'reach'], false] as unknown as ExpressionSpecification
const isHovered = ['boolean', ['feature-state', 'hover'], false] as unknown as ExpressionSpecification
const isSelected = ['boolean', ['feature-state', 'selected'], false] as unknown as ExpressionSpecification

function tierMatch(values: Record<ZipTier, string>, fallback: string): ExpressionSpecification {
  return [
    'match', tierState,
    'affordable', values.affordable,
    'stretch', values.stretch,
    'unaffordable', values.unaffordable,
    fallback,
  ] as unknown as ExpressionSpecification
}

export const ZIP_FILL_COLOR = tierMatch(TIER_FILL, NO_DATA_FILL)
export const ZIP_LINE_COLOR = tierMatch(TIER_LINE, NO_DATA_LINE)

export function zipFillOpacity(commute: boolean): ExpressionSpecification {
  const expression = commute
    ? ['case', hasTier, TIER_FILL_OPACITY_COMMUTE, isReached, NO_DATA_FILL_OPACITY, OUTSIDE_REACH_OPACITY]
    : ['case', hasTier, TIER_FILL_OPACITY, NO_DATA_FILL_OPACITY]
  return expression as unknown as ExpressionSpecification
}

export function zipOutlineColor(commute: boolean): ExpressionSpecification {
  const expression = commute ? ['case', isReached, REACH_LINE, ZIP_LINE_COLOR] : ZIP_LINE_COLOR
  return expression as unknown as ExpressionSpecification
}

export function zipOutlineOpacity(commute: boolean): ExpressionSpecification | number {
  if (!commute) return 1
  return ['case', isReached, 0.9, 0.3] as unknown as ExpressionSpecification
}

const inScope = ['boolean', ['feature-state', 'scope'], false] as unknown as ExpressionSpecification

/** Faded dots for ZIPs beside an open state or commute zone, hidden where that area draws its own ZIPs. */
export function zipFieldOpacity(): ExpressionSpecification {
  return ['case', inScope, 0, hasTier, 0.55, 0.25] as unknown as ExpressionSpecification
}

export const ZIP_FIELD_RADIUS = [
  'interpolate', ['linear'], ['zoom'], 3, 1.5, 6, 2.5, 8, 4, 11, 7,
] as unknown as ExpressionSpecification

export const ZIP_FOCUS_WIDTH = ['case', isSelected, 3.5, isHovered, 2.5, 0] as unknown as ExpressionSpecification
export const ZIP_FOCUS_COLOR = ['case', isSelected, SELECTED_LINE, FOCUS_LINE] as unknown as ExpressionSpecification

const statePct = ['number', ['coalesce', ['feature-state', 'pct'], -1]] as unknown as ExpressionSpecification

export const STATE_FILL_COLOR = [
  'step', statePct, STATE_NO_DATA_FILL,
  ...CHOROPLETH_STEPS.flatMap((step) => [step.min, step.color]),
] as unknown as ExpressionSpecification

export const STATE_FILL_OPACITY = ['case', ['>=', statePct, 0], 0.75, 0.5] as unknown as ExpressionSpecification
export const STATE_LINE_COLOR = ['case', isHovered, FOCUS_LINE, '#374151'] as unknown as ExpressionSpecification
export const STATE_LINE_WIDTH = ['case', isHovered, 3, 1] as unknown as ExpressionSpecification

export function tierByZip(markers: ZipMarker[]): Map<string, ZipTier> {
  return new Map(markers.map((marker) => [marker.zip, marker.tier]))
}

export interface FeatureStateDiff<V> {
  set: [string, V][]
  remove: string[]
}

/** The minimal set of feature-state writes that turns `prev` into `next`. */
export function diffFeatureStates<V>(prev: Map<string, V>, next: Map<string, V>): FeatureStateDiff<V> {
  const set: [string, V][] = []
  const remove: string[] = []
  for (const [id, value] of next) if (prev.get(id) !== value) set.push([id, value])
  for (const id of prev.keys()) if (!next.has(id)) remove.push(id)
  return { set, remove }
}
