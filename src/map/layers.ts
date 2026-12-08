import type { LayerSpecification, Map as MapLibreMap, SourceSpecification, StyleSpecification, TransformStyleFunction } from 'maplibre-gl'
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
    [SOURCE.work]: { type: 'geojson', data: EMPTY_COLLECTION },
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
    // A map layer, not a DOM marker, so the basemap's place names stay readable above it.
    {
      id: 'work-pin-halo',
      type: 'circle',
      source: SOURCE.work,
      paint: { 'circle-radius': 14, 'circle-color': '#2563eb', 'circle-opacity': 0.25 },
    },
    {
      id: 'work-pin',
      type: 'circle',
      source: SOURCE.work,
      paint: { 'circle-radius': 7, 'circle-color': '#2563eb', 'circle-stroke-width': 3, 'circle-stroke-color': '#ffffff' },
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

const PLAIN_BACKGROUND: Record<MapTheme, string> = { light: '#f2f3f0', dark: '#111418' }
export const PLAIN_BACKGROUND_LAYER = 'plain-background'

/** A basemap-free style: the overlay draws on a flat background until (or unless) the real basemap arrives. */
export function plainStyle(theme: MapTheme): StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [{ id: PLAIN_BACKGROUND_LAYER, type: 'background', paint: { 'background-color': PLAIN_BACKGROUND[theme] } }],
  }
}

// Place labels thin out with zoom so a national or state view is not strewn with names across the fills.
const LABEL_MIN_ZOOM: Record<string, number> = {
  label_country_1: 5,
  label_country_2: 5,
  label_country_3: 5,
  label_state: 7,
  label_city_capital: 5,
  label_city: 5,
  label_town: 7,
  label_village: 10,
  label_other: 9,
  // The dark style names the same label layers differently.
  place_country_other: 5,
  place_country_minor: 5,
  place_country_major: 5,
  place_state: 7,
  place_city_large: 5,
  place_city: 5,
  place_town: 7,
  place_village: 10,
  place_suburb: 11,
  place_other: 9,
}
// The natural-earth shading and the planet-scale vector tiles are the heaviest downloads and mean little on a phone.
const NARROW_VECTOR_MIN_ZOOM = 4
const SHADED_RELIEF_SOURCE = 'ne2_shaded'

function tuneLabel(layer: LayerSpecification, theme: MapTheme): LayerSpecification {
  if (layer.type !== 'symbol' || !layer.layout || !('text-field' in layer.layout)) return layer
  const dark = theme === 'dark'
  const minzoom = LABEL_MIN_ZOOM[layer.id]
  return {
    ...layer,
    ...(minzoom === undefined ? {} : { minzoom }),
    layout: { ...layer.layout, 'text-transform': 'none' },
    paint: {
      ...layer.paint,
      ...(dark ? { 'text-color': '#e5e7eb' } : {}),
      'text-halo-color': dark ? '#0c0c0c' : '#ffffff',
      'text-halo-width': 2,
    },
  }
}

export function tuneBasemap(style: StyleSpecification, theme: MapTheme, narrow: boolean): StyleSpecification {
  const sources = { ...style.sources }
  if (narrow) {
    delete sources[SHADED_RELIEF_SOURCE]
    for (const [id, source] of Object.entries(sources)) {
      if (source.type === 'vector') sources[id] = { ...source, minzoom: NARROW_VECTOR_MIN_ZOOM }
    }
  }
  const layers = style.layers
    .filter((layer) => !narrow || !('source' in layer) || layer.source !== SHADED_RELIEF_SOURCE)
    .map((layer) => tuneLabel(layer, theme))
  return { ...style, sources, layers }
}

export function basemapTransform(theme: MapTheme, narrow: boolean): TransformStyleFunction {
  return (_previous, next) => tuneBasemap(next, theme, narrow)
}

/**
 * Adds the basemap beneath and above the overlay without replacing the style, so the choropleth that is
 * already drawn never blinks. Shapes go below the overlay and place labels above it, as in a single style.
 */
export function addBasemap(map: MapLibreMap, style: StyleSpecification, theme: MapTheme, narrow: boolean): void {
  const tuned = tuneBasemap(style, theme, narrow)
  for (const [id, source] of Object.entries(tuned.sources)) if (!map.getSource(id)) map.addSource(id, source)
  if (tuned.glyphs) map.setGlyphs(tuned.glyphs)
  if (typeof tuned.sprite === 'string') map.setSprite(tuned.sprite)
  const anchor = overlayAnchorIndex(tuned.layers)
  tuned.layers.forEach((layer, index) => map.addLayer(layer, index < anchor ? 'states-fill' : undefined))
}

const OVERLAY_SOURCE_IDS = Object.values(SOURCE) as string[]

/**
 * Swaps the basemap in place. The overlay sources keep their data and the layers are rebuilt in the new
 * palette, so the camera and loaded ZIP shapes survive a theme change.
 */
export function swapBasemap(map: MapLibreMap, style: string | StyleSpecification, theme: MapTheme, narrow: boolean): void {
  map.setStyle(style, {
    diff: false,
    transformStyle: (previous, incoming) => {
      const next = basemapTransform(theme, narrow)(previous, incoming)
      const sources = { ...next.sources }
      for (const id of OVERLAY_SOURCE_IDS) if (previous?.sources[id]) sources[id] = previous.sources[id]
      const layers = [...next.layers]
      layers.splice(overlayAnchorIndex(layers), 0, ...overlayLayers(theme))
      return { ...next, sources, layers }
    },
  })
}

/**
 * Re-colours a style that has no basemap, in place. Replacing the style would drop the feature state and the
 * data of every overlay source, and with no basemap nothing else needs swapping.
 */
export function recolorPlainStyle(map: MapLibreMap, theme: MapTheme): void {
  map.setPaintProperty(PLAIN_BACKGROUND_LAYER, 'background-color', PLAIN_BACKGROUND[theme])
  for (const layer of overlayLayers(theme)) {
    for (const [property, value] of Object.entries(layer.paint ?? {})) map.setPaintProperty(layer.id, property as never, value as never)
  }
}

export function setVisible(map: MapLibreMap, layerIds: readonly string[], visible: boolean): void {
  for (const id of layerIds) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none')
}

export function setCommuteStyling(map: MapLibreMap, commute: boolean, theme: MapTheme = 'light'): void {
  map.setPaintProperty('zcta-fill', 'fill-opacity', zipFillOpacity(commute))
  map.setPaintProperty('zcta-line', 'line-color', zipOutlineColor(commute, MAP_PALETTES[theme]))
  map.setPaintProperty('zcta-line', 'line-opacity', zipOutlineOpacity(commute))
}
