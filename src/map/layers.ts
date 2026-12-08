import type { LayerSpecification, Map as MapLibreMap, SourceSpecification } from 'maplibre-gl'
import {
  STATE_FILL_COLOR,
  STATE_FILL_OPACITY,
  STATE_LINE_COLOR,
  STATE_LINE_WIDTH,
  TIER_FILL,
  TIER_LINE,
  ZIP_FILL_COLOR,
  ZIP_FOCUS_COLOR,
  ZIP_FOCUS_WIDTH,
  ZIP_FIELD_RADIUS,
  ZIP_LINE_COLOR,
  zipFieldOpacity,
  zipFillOpacity,
  zipOutlineColor,
  zipOutlineOpacity,
} from '../utils/mapExpressions'
import { EMPTY_COLLECTION, FIELD_LAYER, SOURCE } from './constants'

export function overlaySources(): Record<string, SourceSpecification> {
  return {
    [SOURCE.states]: { type: 'geojson', data: EMPTY_COLLECTION, promoteId: 'STUSPS' },
    [SOURCE.zcta]: { type: 'geojson', data: EMPTY_COLLECTION, promoteId: 'zip', maxzoom: 12, tolerance: 0.6 },
    [SOURCE.field]: { type: 'geojson', data: EMPTY_COLLECTION, promoteId: 'zip' },
    [SOURCE.dots]: { type: 'geojson', data: EMPTY_COLLECTION },
  }
}

const dotTier = ['get', 'tier'] as const

function tierDotValue<T>(values: Record<'affordable' | 'stretch' | 'unaffordable', T>) {
  return ['match', dotTier, 'affordable', values.affordable, 'stretch', values.stretch, values.unaffordable]
}

export function overlayLayers(): LayerSpecification[] {
  return [
    {
      id: 'states-fill',
      type: 'fill',
      source: SOURCE.states,
      paint: { 'fill-color': STATE_FILL_COLOR, 'fill-opacity': STATE_FILL_OPACITY },
    },
    {
      id: 'states-line',
      type: 'line',
      source: SOURCE.states,
      paint: { 'line-color': STATE_LINE_COLOR, 'line-width': STATE_LINE_WIDTH },
    },
    {
      id: FIELD_LAYER,
      type: 'circle',
      source: SOURCE.field,
      layout: { visibility: 'none' },
      paint: {
        'circle-radius': ZIP_FIELD_RADIUS,
        'circle-color': ZIP_FILL_COLOR,
        'circle-opacity': zipFieldOpacity(),
        'circle-stroke-width': 0.5,
        'circle-stroke-color': ZIP_LINE_COLOR,
        'circle-stroke-opacity': zipFieldOpacity(),
      },
    },
    {
      id: 'zcta-fill',
      type: 'fill',
      source: SOURCE.zcta,
      paint: { 'fill-color': ZIP_FILL_COLOR, 'fill-opacity': zipFillOpacity(false) },
    },
    {
      id: 'zcta-line',
      type: 'line',
      source: SOURCE.zcta,
      paint: {
        'line-color': zipOutlineColor(false),
        'line-opacity': zipOutlineOpacity(false),
        'line-width': 1,
      },
    },
    {
      id: 'zcta-focus',
      type: 'line',
      source: SOURCE.zcta,
      paint: { 'line-color': ZIP_FOCUS_COLOR, 'line-width': ZIP_FOCUS_WIDTH },
    },
    {
      id: 'zip-dots',
      type: 'circle',
      source: SOURCE.dots,
      paint: {
        'circle-radius': tierDotValue({ affordable: 6, stretch: 5, unaffordable: 4 }),
        'circle-opacity': 0.85,
        'circle-stroke-width': 1,
        'circle-color': tierDotValue(TIER_FILL),
        'circle-stroke-color': tierDotValue(TIER_LINE),
      },
    },
  ] as unknown as LayerSpecification[]
}

function firstSymbolLayerId(map: MapLibreMap): string | undefined {
  return map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
}

export function addOverlay(map: MapLibreMap): void {
  for (const [id, source] of Object.entries(overlaySources())) map.addSource(id, source)
  // Inserted below the first label layer so place names stay legible above every fill and outline.
  const before = firstSymbolLayerId(map)
  for (const layer of overlayLayers()) map.addLayer(layer, before)
}

export function setVisible(map: MapLibreMap, layerIds: readonly string[], visible: boolean): void {
  for (const id of layerIds) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none')
}

export function setCommuteStyling(map: MapLibreMap, commute: boolean): void {
  map.setPaintProperty('zcta-fill', 'fill-opacity', zipFillOpacity(commute))
  map.setPaintProperty('zcta-line', 'line-color', zipOutlineColor(commute))
  map.setPaintProperty('zcta-line', 'line-opacity', zipOutlineOpacity(commute))
}
