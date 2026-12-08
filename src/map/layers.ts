import type { LayerSpecification, Map as MapLibreMap, SourceSpecification, TransformStyleFunction } from 'maplibre-gl'
import {
  STATE_FILL_OPACITY,
  STATE_LINE_WIDTH,
  stateFillColor,
  stateLineColor,
  zipFillColor,
  zipLineColor,
  ZIP_FIELD_RADIUS,
  zipFieldOpacity,
  zipFillOpacity,
  zipFocusColor,
  zipOutlineColor,
  zipOutlineOpacity,
  ZIP_FOCUS_WIDTH,
} from '../utils/mapExpressions'
import { MAP_PALETTES, type MapTheme } from '../utils/mapPalette'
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

export function overlayLayers(theme: MapTheme = 'light'): LayerSpecification[] {
  const palette = MAP_PALETTES[theme]
  return [
    {
      id: 'states-fill',
      type: 'fill',
      source: SOURCE.states,
      paint: { 'fill-color': stateFillColor(palette), 'fill-opacity': STATE_FILL_OPACITY },
    },
    {
      id: 'states-line',
      type: 'line',
      source: SOURCE.states,
      paint: { 'line-color': stateLineColor(palette), 'line-width': STATE_LINE_WIDTH },
    },
    {
      id: FIELD_LAYER,
      type: 'circle',
      source: SOURCE.field,
      layout: { visibility: 'none' },
      paint: {
        'circle-radius': ZIP_FIELD_RADIUS,
        'circle-color': zipFillColor(palette),
        'circle-opacity': zipFieldOpacity(),
        'circle-stroke-width': 0.5,
        'circle-stroke-color': zipLineColor(palette),
        'circle-stroke-opacity': zipFieldOpacity(),
      },
    },
    {
      id: 'zcta-fill',
      type: 'fill',
      source: SOURCE.zcta,
      paint: { 'fill-color': zipFillColor(palette), 'fill-opacity': zipFillOpacity(false) },
    },
    {
      id: 'zcta-line',
      type: 'line',
      source: SOURCE.zcta,
      paint: {
        'line-color': zipOutlineColor(false, palette),
        'line-opacity': zipOutlineOpacity(false),
        'line-width': 1,
      },
    },
    {
      id: 'zcta-focus',
      type: 'line',
      source: SOURCE.zcta,
      paint: { 'line-color': zipFocusColor(palette), 'line-width': ZIP_FOCUS_WIDTH },
    },
    {
      id: 'zip-dots',
      type: 'circle',
      source: SOURCE.dots,
      paint: {
        'circle-radius': tierDotValue({ affordable: 6, stretch: 5, unaffordable: 4 }),
        'circle-opacity': 0.85,
        'circle-stroke-width': 1,
        'circle-color': tierDotValue(palette.tierFill),
        'circle-stroke-color': tierDotValue(palette.tierLine),
      },
    },
  ] as unknown as LayerSpecification[]
}

/**
 * Index of the first label layer after every road, boundary and fill, so place names stay on top.
 * Some basemaps put a few symbol layers early (water names), which must not pull the overlay beneath the roads.
 */
export function overlayAnchorIndex(layers: readonly { type: string }[]): number {
  const lastShape = layers.findLastIndex((layer) => layer.type !== 'symbol')
  const anchor = layers.findIndex((layer, i) => i > lastShape && layer.type === 'symbol')
  return anchor === -1 ? layers.length : anchor
}

export function addOverlay(map: MapLibreMap, theme: MapTheme = 'light'): void {
  for (const [id, source] of Object.entries(overlaySources())) map.addSource(id, source)
  // Inserted below the label layers so place names stay legible above every fill and outline.
  const layers = map.getStyle().layers
  const before = layers[overlayAnchorIndex(layers)]?.id
  for (const layer of overlayLayers(theme)) map.addLayer(layer, before)
}

/** The dark basemap's labels are dim gray, which disappears against bright tier fills. */
function brightenLabels(layers: LayerSpecification[]): LayerSpecification[] {
  return layers.map((layer) =>
    layer.type === 'symbol' && layer.layout && 'text-field' in layer.layout
      ? { ...layer, paint: { ...layer.paint, 'text-color': '#e5e7eb', 'text-halo-color': '#0c0c0c', 'text-halo-width': 1.5 } }
      : layer,
  )
}

export function basemapTransform(theme: MapTheme): TransformStyleFunction {
  return (_previous, next) => (theme === 'dark' ? { ...next, layers: brightenLabels(next.layers) } : next)
}

const OVERLAY_SOURCE_IDS = Object.values(SOURCE) as string[]

/**
 * Swaps the basemap in place. The overlay sources keep their data and the layers are rebuilt in the new
 * palette, so the camera and loaded ZIP shapes survive a theme change.
 */
export function swapBasemap(map: MapLibreMap, styleUrl: string, theme: MapTheme): void {
  map.setStyle(styleUrl, {
    diff: false,
    transformStyle: (previous, incoming) => {
      const next = basemapTransform(theme)(previous, incoming)
      const sources = { ...next.sources }
      for (const id of OVERLAY_SOURCE_IDS) if (previous?.sources[id]) sources[id] = previous.sources[id]
      const layers = [...next.layers]
      layers.splice(overlayAnchorIndex(layers), 0, ...overlayLayers(theme))
      return { ...next, sources, layers }
    },
  })
}

export function setVisible(map: MapLibreMap, layerIds: readonly string[], visible: boolean): void {
  for (const id of layerIds) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none')
}

export function setCommuteStyling(map: MapLibreMap, commute: boolean, theme: MapTheme = 'light'): void {
  map.setPaintProperty('zcta-fill', 'fill-opacity', zipFillOpacity(commute))
  map.setPaintProperty('zcta-line', 'line-color', zipOutlineColor(commute, MAP_PALETTES[theme]))
  map.setPaintProperty('zcta-line', 'line-opacity', zipOutlineOpacity(commute))
}
