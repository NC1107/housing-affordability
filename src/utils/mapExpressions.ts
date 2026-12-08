import type { ExpressionSpecification } from 'maplibre-gl'
import type { ZipMarker, ZipTier } from '../types'
import { MAP_PALETTES, type ChoroplethStep, type MapPalette } from './mapPalette'

const LIGHT = MAP_PALETTES.light

export const TIER_FILL = LIGHT.tierFill
export const TIER_LINE = LIGHT.tierLine
export const NO_DATA_FILL = LIGHT.noDataFill
export const NO_DATA_FILL_OPACITY = 0.4
export const NO_DATA_LINE = LIGHT.noDataLine
export const STATE_NO_DATA_FILL = LIGHT.stateNoDataFill
export const REACH_LINE = LIGHT.reachLine
export const FOCUS_LINE = LIGHT.focusLine
export const SELECTED_LINE = LIGHT.selectedLine

export const TIER_FILL_OPACITY = 0.68
export const TIER_FILL_OPACITY_COMMUTE = 0.4
export const OUTSIDE_REACH_OPACITY = 0.03

export type { ChoroplethStep }

/** Sequential single-hue ramp, ordered from the lowest share to the highest. */
export const CHOROPLETH_STEPS: ChoroplethStep[] = LIGHT.choropleth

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

export const zipFillColor = (p: MapPalette = LIGHT) => tierMatch(p.tierFill, p.noDataFill)
export const zipLineColor = (p: MapPalette = LIGHT) => tierMatch(p.tierLine, p.noDataLine)
export const ZIP_FILL_COLOR = zipFillColor()
export const ZIP_LINE_COLOR = zipLineColor()

export function zipFillOpacity(commute: boolean): ExpressionSpecification {
  const expression = commute
    ? ['case', hasTier, TIER_FILL_OPACITY_COMMUTE, isReached, NO_DATA_FILL_OPACITY, OUTSIDE_REACH_OPACITY]
    : ['case', hasTier, TIER_FILL_OPACITY, NO_DATA_FILL_OPACITY]
  return expression as unknown as ExpressionSpecification
}

export function zipOutlineColor(commute: boolean, p: MapPalette = LIGHT): ExpressionSpecification {
  const expression = commute ? ['case', isReached, p.reachLine, zipLineColor(p)] : zipLineColor(p)
  return expression as unknown as ExpressionSpecification
}

export function zipOutlineOpacity(commute: boolean): ExpressionSpecification | number {
  if (!commute) return 1
  return ['case', isReached, 0.9, 0.3] as unknown as ExpressionSpecification
}

const inScope = ['boolean', ['feature-state', 'scope'], false] as unknown as ExpressionSpecification

/** Faded dots for ZIPs beside an open state or commute zone, hidden where that area draws its own ZIPs. */
export function zipFieldOpacity(): ExpressionSpecification {
  return ['case', inScope, 0, hasTier, 0.4, 0.15] as unknown as ExpressionSpecification
}

export const ZIP_FIELD_RADIUS = [
  'interpolate', ['linear'], ['zoom'], 3, 0.8, 6, 1.4, 8, 3, 11, 6,
] as unknown as ExpressionSpecification

export const ZIP_FOCUS_WIDTH = ['case', isSelected, 3.5, isHovered, 2.5, 0] as unknown as ExpressionSpecification
export const zipFocusColor = (p: MapPalette = LIGHT) => ['case', isSelected, p.selectedLine, p.focusLine] as unknown as ExpressionSpecification
export const ZIP_FOCUS_COLOR = zipFocusColor()

const statePct = ['number', ['coalesce', ['feature-state', 'pct'], -1]] as unknown as ExpressionSpecification

export const stateFillColor = (p: MapPalette = LIGHT) => [
  'step', statePct, p.stateNoDataFill,
  ...p.choropleth.flatMap((step) => [step.min, step.color]),
] as unknown as ExpressionSpecification
export const STATE_FILL_COLOR = stateFillColor()

export const STATE_FILL_OPACITY = ['case', ['>=', statePct, 0], 0.75, 0.5] as unknown as ExpressionSpecification
export const stateLineColor = (p: MapPalette = LIGHT) => ['case', isHovered, p.focusLine, p.stateLine] as unknown as ExpressionSpecification
export const STATE_LINE_COLOR = stateLineColor()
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
