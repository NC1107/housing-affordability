import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { AttributionControl, Map as MapLibreMap, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { tierByZip as buildTierByZip } from '../utils/mapExpressions'
import { basemapStyleUrl, CONTIGUOUS_US, SOURCE, STATE_LAYERS, ZIP_LAYERS } from './constants'
import { bindInteractions, type InteractionContext, type Interactions } from './interactions'
import { addOverlay, basemapTransform, setCommuteStyling, setVisible, swapBasemap } from './layers'
import { useResolvedTheme } from '../theme/useTheme'
import type { MapViewProps } from './types'
import { deriveMapView } from './types'
import { useFeatureState } from './useFeatureState'
import { useMapCamera } from './useMapCamera'
import { useMapLayerData } from './useMapLayerData'

const COMPACT_ATTRIBUTION_MAX_WIDTH = 640
const NO_REACH = new Map<string, boolean>()

function MapCanvas(props: MapViewProps) {
  const {
    stateGeoJson, stateData, showChoropleth, selectedState,
    zctaGeoJson, zipMarkers, reachable, highlightedZip,
    workLocation, focusZip, fitTarget, suppressPopup,
  } = props

  const containerRef = useRef<HTMLDivElement>(null)
  const interactionsRef = useRef<Interactions | null>(null)
  const markerRef = useRef<Marker | null>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const [mapError, setMapError] = useState<string | null>(null)
  const theme = useResolvedTheme()
  const themeRef = useRef(theme)
  themeRef.current = theme
  const appliedTheme = useRef(theme)

  const view = deriveMapView(showChoropleth, zctaGeoJson, zipMarkers.length)
  const showZipLayers = view.kind === 'zip-polygons'
  const showDots = view.kind === 'zip-dots'
  const commute = reachable !== null

  const tierByZip = useMemo(() => buildTierByZip(zipMarkers), [zipMarkers])
  const stateByCode = useMemo(() => new Map(stateData.map((s) => [s.state, s])), [stateData])
  const statePct = useMemo(() => new Map(stateData.map((s) => [s.state, s.pctAffordable])), [stateData])
  const reachState = useMemo(
    () => (reachable ? new Map([...reachable].map((zip) => [zip, true])) : NO_REACH),
    [reachable],
  )
  const selectedZip = useMemo(
    () => (highlightedZip ? new Map([[highlightedZip, true]]) : NO_REACH),
    [highlightedZip],
  )
  const dotFeatures = useMemo<GeoJSON.FeatureCollection | null>(
    () => showDots
      ? {
          type: 'FeatureCollection',
          features: zipMarkers.map((m) => ({
            type: 'Feature',
            properties: { zip: m.zip, tier: m.tier },
            geometry: { type: 'Point', coordinates: [m.lon, m.lat] },
          })),
        }
      : null,
    [showDots, zipMarkers],
  )

  const context = useRef<InteractionContext>({ props, tierByZip, stateByCode })
  context.current = { props, tierByZip, stateByCode }

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    // The bundled build cannot find the worker next to the library chunk, so point it at the emitted asset.
    setWorkerUrl(workerUrl)

    let instance: MapLibreMap
    try {
      instance = new MapLibreMap({
        container,
        style: basemapStyleUrl(themeRef.current),
        transformStyle: basemapTransform(themeRef.current),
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
    instance.touchZoomRotate.disableRotation()
    instance.addControl(new AttributionControl(), 'bottom-left')
    // MapLibre opens the compact credit on first render, which wraps to two lines on a phone.
    if (container.clientWidth <= COMPACT_ATTRIBUTION_MAX_WIDTH) {
      const credit = container.querySelector('.maplibregl-ctrl-attrib')
      credit?.removeAttribute('open')
      credit?.classList.remove('maplibregl-compact-show')
    }
    instance.addControl(new NavigationControl({ showCompass: false }), 'top-right')

    instance.on('load', () => {
      addOverlay(instance, themeRef.current)
      interactionsRef.current = bindInteractions(instance, context)
      setMap(instance)
    })

    return () => {
      interactionsRef.current?.popup.remove()
      interactionsRef.current = null
      markerRef.current?.remove()
      markerRef.current = null
      instance.remove()
      setMap(null)
    }
  }, [])

  useMapLayerData(map, SOURCE.states, stateGeoJson)
  useMapLayerData(map, SOURCE.zcta, zctaGeoJson)
  useMapLayerData(map, SOURCE.dots, dotFeatures)

  useFeatureState(map, SOURCE.states, 'pct', statePct)
  useFeatureState(map, SOURCE.zcta, 'tier', tierByZip)
  useFeatureState(map, SOURCE.zcta, 'reach', reachState)
  useFeatureState(map, SOURCE.zcta, 'selected', selectedZip)

  useEffect(() => {
    if (!map) return
    setVisible(map, STATE_LAYERS, showChoropleth)
    setVisible(map, ZIP_LAYERS, showZipLayers)
    // Hiding a layer under the cursor never fires mouseleave, so clear the hover state here.
    interactionsRef.current?.clearHover()
  }, [map, showChoropleth, showZipLayers])

  useEffect(() => {
    if (map) setCommuteStyling(map, commute, theme)
  }, [map, commute, theme])

  useEffect(() => {
    if (!map || appliedTheme.current === theme) return
    appliedTheme.current = theme
    swapBasemap(map, basemapStyleUrl(theme), theme)
    // A new style drops feature state and visibility, so the effects keyed on `map` run again once it has loaded.
    setMap(null)
    map.once('style.load', () => setMap(map))
  }, [map, theme])

  useEffect(() => {
    if (suppressPopup) interactionsRef.current?.popup.remove()
  }, [suppressPopup])

  useEffect(() => {
    if (!map) return
    markerRef.current?.remove()
    markerRef.current = workLocation
      ? new Marker({ color: '#2563eb' }).setLngLat([workLocation.lon, workLocation.lat]).addTo(map)
      : null
  }, [map, workLocation])

  useMapCamera(map, { focusZip, zctaGeoJson, stateGeoJson, selectedState, fitTarget })

  return (
    <>
      <div
        ref={containerRef}
        className="h-full w-full"
        data-testid="map"
        data-map-ready={map !== null}
        data-view={view.kind}
        data-polygon-count={zctaGeoJson?.features.length ?? 0}
        data-reach-count={reachable?.size ?? 0}
      />
      {mapError && (
        <div role="alert" className="absolute inset-0 flex items-center justify-center bg-gray-100 p-6 text-center text-sm text-gray-700">
          {mapError}
        </div>
      )}
    </>
  )
}

export default memo(MapCanvas)
