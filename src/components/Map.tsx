import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import type {
  AffordabilityInputs,
  FocusZip,
  HousingDataEntry,
  StateAffordability,
  WorkLocation,
  ZipMarker,
} from '../types'
import MapLegend from './MapLegend'
import { formatCurrency } from '../utils/format'
import { geometryBounds, type LngLatBounds } from '../utils/geometry'
import {
  NO_DATA_FILL,
  NO_DATA_LINE,
  STATE_NO_DATA_FILL,
  TIER_FILL,
  TIER_LINE,
  groupZipsByTier,
  stateFillExpression,
  zipMembership,
  zipTierMatch,
} from '../utils/mapExpressions'

export const OPENFREEMAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'

const OSM_ATTRIBUTION =
  '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">&copy; OpenStreetMap contributors</a>'

const CONTIGUOUS_US: LngLatBounds = [[-125, 24], [-66.5, 49.6]]
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
const NO_ZIP = ['==', ['get', 'zip'], ''] as maplibregl.FilterSpecification

export interface FitTarget {
  key: string
  bounds: LngLatBounds
}

interface MapViewProps {
  stateGeoJson: GeoJSON.FeatureCollection | null
  stateData: StateAffordability[]
  showChoropleth: boolean
  onStateClick: (stateCode: string) => void
  selectedState: string | null
  zctaGeoJson: GeoJSON.FeatureCollection | null
  zipMarkers: ZipMarker[]
  entryByZip: Map<string, HousingDataEntry>
  reachable: Set<string> | null
  commuteTimes: Record<string, number> | null
  highlightedZip: string | null
  onZipClick: (zip: string) => void
  workLocation: WorkLocation | null
  focusZip: FocusZip | null
  fitTarget: FitTarget | null
  affordability: AffordabilityInputs
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)
}

function firstSymbolLayerId(map: MapLibreMap): string | undefined {
  return map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
}

function addOverlayLayers(map: MapLibreMap): void {
  const before = firstSymbolLayerId(map)

  map.addSource('states', { type: 'geojson', data: EMPTY })
  map.addLayer({ id: 'states-fill', type: 'fill', source: 'states', paint: { 'fill-color': STATE_NO_DATA_FILL, 'fill-opacity': 0.7 } }, before)
  map.addLayer({ id: 'states-line', type: 'line', source: 'states', paint: { 'line-color': '#374151', 'line-width': 1 } }, before)
  map.addLayer({
    id: 'states-hover',
    type: 'line',
    source: 'states',
    filter: ['==', ['get', 'STUSPS'], ''],
    paint: { 'line-color': '#111827', 'line-width': 3 },
  }, before)

  map.addSource('zcta', { type: 'geojson', data: EMPTY, maxzoom: 12, tolerance: 0.6 })
  map.addLayer({ id: 'zcta-fill', type: 'fill', source: 'zcta', paint: { 'fill-color': NO_DATA_FILL, 'fill-opacity': 0.2 } }, before)
  map.addLayer({ id: 'zcta-line', type: 'line', source: 'zcta', paint: { 'line-color': NO_DATA_LINE, 'line-width': 1 } }, before)
  map.addLayer({
    id: 'zcta-nodata-line',
    type: 'line',
    source: 'zcta',
    paint: { 'line-color': NO_DATA_LINE, 'line-width': 1, 'line-dasharray': [3, 3] },
  }, before)
  map.addLayer({ id: 'zcta-reach', type: 'line', source: 'zcta', filter: NO_ZIP, paint: { 'line-color': '#2563eb', 'line-width': 2 } }, before)
  map.addLayer({ id: 'zcta-hover', type: 'line', source: 'zcta', filter: NO_ZIP, paint: { 'line-color': '#111827', 'line-width': 2.5 } }, before)
  map.addLayer({ id: 'zcta-selected', type: 'line', source: 'zcta', filter: NO_ZIP, paint: { 'line-color': '#1d4ed8', 'line-width': 3.5 } }, before)

  map.addSource('zip-dots', { type: 'geojson', data: EMPTY })
  map.addLayer({
    id: 'zip-dots',
    type: 'circle',
    source: 'zip-dots',
    paint: {
      'circle-radius': 5,
      'circle-opacity': 0.8,
      'circle-stroke-width': 1,
      'circle-color': ['match', ['get', 'tier'], 'affordable', TIER_FILL.affordable, 'stretch', TIER_FILL.stretch, TIER_FILL.unaffordable],
      'circle-stroke-color': ['match', ['get', 'tier'], 'affordable', TIER_LINE.affordable, 'stretch', TIER_LINE.stretch, TIER_LINE.unaffordable],
    },
  }, before)
}

function setVisible(map: MapLibreMap, layerIds: string[], visible: boolean): void {
  for (const id of layerIds) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none')
}

function MapView(props: MapViewProps) {
  const {
    stateGeoJson, stateData, showChoropleth, selectedState,
    zctaGeoJson, zipMarkers, reachable, highlightedZip,
    workLocation, focusZip, fitTarget, affordability,
  } = props

  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markerRef = useRef<maplibregl.Marker | null>(null)
  const popupRef = useRef<maplibregl.Popup | null>(null)
  const propsRef = useRef(props)
  propsRef.current = props
  const [ready, setReady] = useState(false)
  const [mapError, setMapError] = useState<string | null>(null)

  const zipGroups = useMemo(() => groupZipsByTier(zipMarkers), [zipMarkers])
  const hasPolygons = !!zctaGeoJson?.features.length
  const showZipLayers = !showChoropleth && hasPolygons
  const showDots = !showChoropleth && !hasPolygons && zipMarkers.length > 0
  const legendMode = showChoropleth ? 'choropleth' : zipMarkers.length > 0 ? 'zip' : 'hidden'

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    // The bundled build cannot find the worker next to the library chunk, so point it at the emitted asset.
    maplibregl.setWorkerUrl(workerUrl)

    let map: MapLibreMap
    try {
      map = new maplibregl.Map({
        container,
        style: OPENFREEMAP_STYLE_URL,
        bounds: CONTIGUOUS_US,
        fitBoundsOptions: { padding: 10 },
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      })
    } catch {
      setMapError('The map could not start. It needs a browser with WebGL enabled.')
      return undefined
    }
    mapRef.current = map
    map.touchZoomRotate.disableRotation()
    map.addControl(new maplibregl.AttributionControl({ compact: false, customAttribution: OSM_ATTRIBUTION }), 'bottom-left')
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')

    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'affordzip-popup' })
    popupRef.current = popup
    const pointer = () => { map.getCanvas().style.cursor = 'pointer' }
    const defaultCursor = () => { map.getCanvas().style.cursor = '' }

    map.on('load', () => {
      addOverlayLayers(map)

      map.on('mousemove', 'states-fill', (e: MapLayerMouseEvent) => {
        const code = e.features?.[0]?.properties?.STUSPS as string | undefined
        if (!code) return
        map.setFilter('states-hover', ['==', ['get', 'STUSPS'], code])
        const info = propsRef.current.stateData.find((s) => s.state === code)
        if (!info) { popup.remove(); return }
        popup
          .setLngLat(e.lngLat)
          .setHTML(
            `<strong>${escapeHtml(info.stateName)}</strong><br/>${info.pctAffordable}% affordable or stretch<br/>` +
            `${info.affordableCount + info.stretchCount} / ${info.totalZips} ZIPs` +
            `<div class="affordzip-popup-muted">Median home ${info.medianHomeValue !== null ? formatCurrency(info.medianHomeValue) : 'N/A'}<br/>` +
            `Median rent ${info.medianRent !== null ? formatCurrency(info.medianRent) : 'N/A'}/mo</div>`,
          )
          .addTo(map)
      })
      map.on('mouseleave', 'states-fill', () => {
        map.setFilter('states-hover', ['==', ['get', 'STUSPS'], ''])
        popup.remove()
      })
      map.on('click', 'states-fill', (e: MapLayerMouseEvent) => {
        const code = e.features?.[0]?.properties?.STUSPS as string | undefined
        if (code && propsRef.current.stateData.some((s) => s.state === code)) propsRef.current.onStateClick(code)
      })
      map.on('mouseenter', 'states-fill', pointer)
      map.on('mouseleave', 'states-fill', defaultCursor)

      map.on('mousemove', 'zcta-fill', (e: MapLayerMouseEvent) => {
        const zip = e.features?.[0]?.properties?.zip as string | undefined
        if (!zip) return
        map.setFilter('zcta-hover', ['==', ['get', 'zip'], zip])
        const entry = propsRef.current.entryByZip.get(zip)
        const minutes = propsRef.current.commuteTimes?.[zip]
        const tier = propsRef.current.zipMarkers.find((m) => m.zip === zip)?.tier
        popup
          .setLngLat(e.lngLat)
          .setHTML(
            `<strong>${escapeHtml(zip)}</strong>${entry?.name ? ` ${escapeHtml(entry.name)}` : ''}` +
            (tier ? `<br/>${tier}` : '') +
            (minutes !== undefined ? `<br/>${minutes === 0 ? 'Work ZIP' : `${minutes} min drive`}` : ''),
          )
          .addTo(map)
      })
      map.on('mouseleave', 'zcta-fill', () => {
        map.setFilter('zcta-hover', NO_ZIP)
        popup.remove()
      })
      map.on('click', 'zcta-fill', (e: MapLayerMouseEvent) => {
        const zip = e.features?.[0]?.properties?.zip as string | undefined
        if (zip) propsRef.current.onZipClick(zip)
      })
      map.on('mouseenter', 'zcta-fill', pointer)
      map.on('mouseleave', 'zcta-fill', defaultCursor)

      map.on('click', 'zip-dots', (e: MapLayerMouseEvent) => {
        const zip = e.features?.[0]?.properties?.zip as string | undefined
        if (zip) propsRef.current.onZipClick(zip)
      })
      map.on('mouseenter', 'zip-dots', pointer)
      map.on('mouseleave', 'zip-dots', defaultCursor)

      setReady(true)
    })

    return () => {
      popup.remove()
      markerRef.current?.remove()
      markerRef.current = null
      map.remove()
      mapRef.current = null
      setReady(false)
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    ;(map.getSource('states') as GeoJSONSource).setData(stateGeoJson ?? EMPTY)
  }, [ready, stateGeoJson])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    map.setPaintProperty('states-fill', 'fill-color', stateFillExpression(stateData))
    map.setPaintProperty('states-fill', 'fill-opacity', ['match', ['get', 'STUSPS'], stateData.map((s) => s.state).concat('__'), 0.75, 0.5])
  }, [ready, stateData])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    setVisible(map, ['states-fill', 'states-line', 'states-hover'], showChoropleth)
    // Hiding a layer under the cursor never fires mouseleave, so clear the hover state here.
    popupRef.current?.remove()
    map.setFilter('states-hover', ['==', ['get', 'STUSPS'], ''])
  }, [ready, showChoropleth])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    ;(map.getSource('zcta') as GeoJSONSource).setData(zctaGeoJson ?? EMPTY)
  }, [ready, zctaGeoJson])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const dimmed = reachable !== null
    const tiered = [...zipGroups.affordable, ...zipGroups.stretch, ...zipGroups.unaffordable]

    map.setPaintProperty('zcta-fill', 'fill-color', zipTierMatch(zipGroups, TIER_FILL, NO_DATA_FILL))
    map.setPaintProperty('zcta-fill', 'fill-opacity', zipTierMatch(zipGroups, { affordable: 0.55, stretch: 0.55, unaffordable: 0.55 }, dimmed ? 0.03 : 0.2))
    map.setPaintProperty('zcta-line', 'line-color', zipTierMatch(zipGroups, TIER_LINE, NO_DATA_LINE))
    map.setFilter('zcta-line', zipMembership(tiered, true) as maplibregl.FilterSpecification)
    map.setFilter('zcta-nodata-line', zipMembership(tiered, false) as maplibregl.FilterSpecification)
    map.setPaintProperty('zcta-nodata-line', 'line-opacity', dimmed ? 0.35 : 1)
    map.setFilter(
      'zcta-reach',
      reachable ? (zipMembership([...reachable], true) as maplibregl.FilterSpecification) : NO_ZIP,
    )
  }, [ready, zipGroups, reachable])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    setVisible(map, ['zcta-fill', 'zcta-line', 'zcta-nodata-line', 'zcta-reach', 'zcta-hover', 'zcta-selected'], showZipLayers)
  }, [ready, showZipLayers])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    map.setFilter('zcta-selected', highlightedZip ? ['==', ['get', 'zip'], highlightedZip] : NO_ZIP)
  }, [ready, highlightedZip])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    const features: GeoJSON.Feature[] = showDots
      ? zipMarkers.map((m) => ({
          type: 'Feature',
          properties: { zip: m.zip, tier: m.tier },
          geometry: { type: 'Point', coordinates: [m.lon, m.lat] },
        }))
      : []
    ;(map.getSource('zip-dots') as GeoJSONSource).setData({ type: 'FeatureCollection', features })
  }, [ready, showDots, zipMarkers])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    markerRef.current?.remove()
    markerRef.current = null
    if (workLocation) {
      markerRef.current = new maplibregl.Marker({ color: '#2563eb' })
        .setLngLat([workLocation.lon, workLocation.lat])
        .addTo(map)
    }
  }, [ready, workLocation])

  const lastFocusRef = useRef('')
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !focusZip) return
    const key = `${focusZip.zip}-${focusZip._t ?? 0}`
    if (key === lastFocusRef.current) return
    lastFocusRef.current = key

    const feature = zctaGeoJson?.features.find((f) => (f.properties as { zip?: string } | null)?.zip === focusZip.zip)
    const bounds = geometryBounds(feature?.geometry)
    if (bounds) map.fitBounds(bounds, { padding: 60, maxZoom: 13, duration: 900 })
    else map.flyTo({ center: [focusZip.lon, focusZip.lat], zoom: 10.5, duration: 900 })
  }, [ready, focusZip, zctaGeoJson])

  const lastStateRef = useRef<string | null>(null)
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !stateGeoJson || !selectedState) {
      if (!selectedState) lastStateRef.current = null
      return
    }
    if (lastStateRef.current === selectedState) return
    lastStateRef.current = selectedState
    const feature = stateGeoJson.features.find((f) => (f.properties as { STUSPS?: string } | null)?.STUSPS === selectedState)
    const bounds = geometryBounds(feature?.geometry)
    if (bounds) map.fitBounds(bounds, { padding: 40, duration: 900 })
  }, [ready, stateGeoJson, selectedState])

  const lastFitRef = useRef('')
  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map || !fitTarget || fitTarget.key === lastFitRef.current) return
    lastFitRef.current = fitTarget.key
    map.fitBounds(fitTarget.bounds, { padding: 50, maxZoom: 11, duration: 900 })
  }, [ready, fitTarget])

  return (
    <div className="relative h-full w-full">
      <div
        ref={containerRef}
        className="h-full w-full"
        data-testid="map"
        data-map-ready={ready}
        data-view={showChoropleth ? 'choropleth' : showZipLayers ? 'zip-polygons' : showDots ? 'zip-dots' : 'empty'}
        data-polygon-count={zctaGeoJson?.features.length ?? 0}
        data-reach-count={reachable?.size ?? 0}
      />
      {mapError && (
        <div role="alert" className="absolute inset-0 flex items-center justify-center bg-gray-100 p-6 text-center text-sm text-gray-700">
          {mapError}
        </div>
      )}
      <MapLegend mode={legendMode} affordability={affordability} commuteActive={reachable !== null} />
    </div>
  )
}

export default React.memo(MapView)
