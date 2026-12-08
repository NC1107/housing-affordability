import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AttributionControl, Map as MapLibreMap, NavigationControl, setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import { tierByZip as buildTierByZip } from '../utils/mapExpressions'
import { basemapStyleUrl, CONTIGUOUS_US, FIELD_LAYER, SOURCE, STATE_LAYERS, ZIP_LAYERS } from './constants'
import { bindInteractions, type InteractionContext, type Interactions } from './interactions'
import { addBasemap, addOverlay, plainStyle, recolorPlainStyle, setCommuteStyling, setVisible, swapBasemap } from './layers'
import { fetchBasemapStyle } from './basemap'
import { useResolvedTheme } from '../theme/useTheme'
import type { ZipTier } from '../types'
import type { MapViewProps } from './types'
import { deriveMapView } from './types'
import { useFeatureState } from './useFeatureState'
import { useMapCamera } from './useMapCamera'
import { useMapLayerData } from './useMapLayerData'

const COMPACT_ATTRIBUTION_MAX_WIDTH = 640
const BASEMAP_DEFER_CAP_MS = 2500
const BASEMAP_RETRY_DELAYS_MS = [20_000, 60_000, 180_000]
const NO_REACH = new Map<string, boolean>()

function MapCanvas(props: MapViewProps) {
  const {
    stateGeoJson, stateData, showChoropleth, selectedState,
    zctaGeoJson, zipMarkers, reachable, highlightedZip,
    workLocation, focusZip, fitTarget, suppressPopup, inset,
    fieldEntries, fieldTiers, fieldActive, fieldScope, onSettled,
  } = props
  const onSettledRef = useRef(onSettled)
  onSettledRef.current = onSettled

  const containerRef = useRef<HTMLDivElement>(null)
  const interactionsRef = useRef<Interactions | null>(null)
  const [map, setMap] = useState<MapLibreMap | null>(null)
  const [mapError, setMapError] = useState<string | null>(null)
  const theme = useResolvedTheme()
  const themeRef = useRef(theme)
  themeRef.current = theme
  const appliedTheme = useRef(theme)
  // The overlay draws on a plain background first; the basemap joins it afterwards or never, if its host fails.
  const [basemap, setBasemap] = useState<'pending' | 'on' | 'failed'>('pending')
  const basemapRef = useRef(basemap)
  basemapRef.current = basemap
  const narrowRef = useRef(false)
  const startBasemapRef = useRef<() => void>(() => undefined)
  const settledRef = useRef(false)
  const [tileTrouble, setTileTrouble] = useState(false)
  const [camera, setCamera] = useState({ zoom: 0, center: '' })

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
  const fieldFeatures = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: 'FeatureCollection',
      features: fieldEntries.map((e) => ({
        type: 'Feature',
        properties: { zip: e.zip },
        geometry: { type: 'Point', coordinates: [e.lon, e.lat] },
      })),
    }),
    [fieldEntries],
  )
  const fieldTierState = useMemo(() => {
    const known = new Map<string, ZipTier>()
    for (const { zip } of fieldEntries) {
      const tier = fieldTiers.get(zip)
      if (tier && tier !== 'unknown') known.set(zip, tier)
    }
    return known
  }, [fieldEntries, fieldTiers])
  const hideInScope = showZipLayers || showDots
  const fieldScopeState = useMemo(
    () => (fieldScope && hideInScope ? new Map([...fieldScope].map((zip) => [zip, true])) : NO_REACH),
    [fieldScope, hideInScope],
  )
  const workFeature = useMemo<GeoJSON.FeatureCollection | null>(
    () => workLocation
      ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [workLocation.lon, workLocation.lat] } }] }
      : null,
    [workLocation],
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

  const context = useRef<InteractionContext>({ props, tierByZip, stateByCode, fieldTiers: fieldTierState })
  context.current = { props, tierByZip, stateByCode, fieldTiers: fieldTierState }

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    // The bundled build cannot find the worker next to the library chunk, so point it at the emitted asset.
    setWorkerUrl(workerUrl)

    let instance: MapLibreMap
    try {
      instance = new MapLibreMap({
        container,
        style: plainStyle(themeRef.current),
        bounds: CONTIGUOUS_US,
        fitBoundsOptions: { padding: 10 },
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      })
    } catch {
      setMapError('The map could not start. It needs a browser with WebGL enabled.')
      onSettledRef.current?.()
      return undefined
    }
    narrowRef.current = container.clientWidth <= COMPACT_ATTRIBUTION_MAX_WIDTH
    instance.touchZoomRotate.disableRotation()
    const canvas = instance.getCanvas()
    canvas.setAttribute('role', 'application')
    canvas.setAttribute('aria-roledescription', 'map')
    canvas.setAttribute('aria-label', 'Affordability map. The Area panel lists the same results as text.')
    // The expanded credit wraps to two lines on a phone and crowds the legend on a touch screen, so those keep the (i) button.
    const compactCredit = narrowRef.current || window.matchMedia('(pointer: coarse)').matches
    instance.addControl(new AttributionControl({ compact: compactCredit ? true : undefined }), 'bottom-right')
    // MapLibre opens the compact credit on first render and again when the basemap's sources arrive, which wraps to two
    // lines on a phone and runs under the legend, so it is closed again until the visitor opens it.
    let stopCollapsing = () => {}
    if (compactCredit) {
      const credit = container.querySelector('.maplibregl-ctrl-attrib')
      // Only touch what is set: rewriting an unchanged attribute still queues a mutation, which would loop the observer.
      const collapse = () => {
        if (credit?.hasAttribute('open')) credit.removeAttribute('open')
        if (credit?.classList.contains('maplibregl-compact-show')) credit.classList.remove('maplibregl-compact-show')
      }
      collapse()
      if (credit) {
        const observer = new MutationObserver(collapse)
        observer.observe(credit, { attributes: true, attributeFilter: ['open', 'class'] })
        stopCollapsing = () => observer.disconnect()
        credit.addEventListener('pointerdown', stopCollapsing, { once: true, capture: true })
        credit.addEventListener('keydown', stopCollapsing, { once: true, capture: true })
      }
    }
    instance.addControl(new NavigationControl({ showCompass: false }), 'top-right')

    let disposed = false
    let loading = false
    let retries = 0
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    const loadBasemap = () => {
      if (loading || disposed) return
      loading = true
      clearTimeout(retryTimer)
      const theme = themeRef.current
      fetchBasemapStyle(basemapStyleUrl(theme)).then(
        (style) => {
          loading = false
          if (disposed) return
          if (themeRef.current !== theme) {
            loadBasemap()
            return
          }
          addBasemap(instance, style, theme, narrowRef.current)
          setBasemap('on')
        },
        () => {
          loading = false
          if (disposed) return
          setBasemap('failed')
          // A style that was only slow or briefly unreachable should still arrive later in a long session.
          if (retries < BASEMAP_RETRY_DELAYS_MS.length) retryTimer = setTimeout(loadBasemap, BASEMAP_RETRY_DELAYS_MS[retries++])
        },
      )
    }
    startBasemapRef.current = () => {
      if (basemapRef.current === 'pending') loadBasemap()
    }
    const onOnline = () => {
      if (basemapRef.current === 'failed') loadBasemap()
    }
    window.addEventListener('online', onOnline)

    instance.on('load', () => {
      addOverlay(instance, themeRef.current)
      interactionsRef.current = bindInteractions(instance, context)
      setMap(instance)
    })
    instance.on('moveend', () => setCamera({ zoom: instance.getZoom(), center: instance.getCenter().toArray().join(',') }))
    instance.on('error', (event) => {
      if ((event as { sourceId?: string }).sourceId === 'openmaptiles' && basemapRef.current === 'on') setTileTrouble(true)
    })

    return () => {
      disposed = true
      stopCollapsing()
      clearTimeout(retryTimer)
      window.removeEventListener('online', onOnline)
      interactionsRef.current?.popup.remove()
      interactionsRef.current = null
      instance.remove()
      setMap(null)
    }
  }, [])

  useMapLayerData(map, SOURCE.states, stateGeoJson)
  useMapLayerData(map, SOURCE.zcta, zctaGeoJson)
  useMapLayerData(map, SOURCE.dots, dotFeatures)
  useMapLayerData(map, SOURCE.field, fieldFeatures, fieldActive)
  useMapLayerData(map, SOURCE.work, workFeature)

  useFeatureState(map, SOURCE.states, 'pct', statePct)
  useFeatureState(map, SOURCE.zcta, 'tier', tierByZip)
  useFeatureState(map, SOURCE.zcta, 'reach', reachState)
  useFeatureState(map, SOURCE.zcta, 'selected', selectedZip)
  useFeatureState(map, SOURCE.field, 'tier', fieldTierState)
  useFeatureState(map, SOURCE.field, 'scope', fieldScopeState)

  useEffect(() => {
    if (!map) return
    setVisible(map, [FIELD_LAYER], fieldActive)
  }, [map, fieldActive])

  useEffect(() => {
    if (!map) return
    // The basemap's dark country name would sit on the deepest fills, and the fills already say "United States".
    const countryLabels = map.getStyle().layers.filter((layer) => /^(label|place)_country/.test(layer.id)).map((layer) => layer.id)
    setVisible(map, countryLabels, view.kind === 'empty')
    setVisible(map, STATE_LAYERS, showChoropleth)
    setVisible(map, ZIP_LAYERS, showZipLayers)
    // Hiding a layer under the cursor never fires mouseleave, so clear the hover state here.
    interactionsRef.current?.clearHover()
  }, [map, showChoropleth, showZipLayers, view.kind, basemap])

  useEffect(() => {
    if (map) setCommuteStyling(map, commute, theme)
  }, [map, commute, theme])

  useEffect(() => {
    if (!map || appliedTheme.current === theme) return
    appliedTheme.current = theme
    if (basemap !== 'on') {
      recolorPlainStyle(map, theme)
      setCommuteStyling(map, commute, theme)
      return
    }
    swapBasemap(map, basemapStyleUrl(theme), theme, narrowRef.current)
    // A new style drops feature state and visibility, so the effects keyed on `map` run again once it has loaded.
    setMap(null)
    map.once('style.load', () => setMap(map))
  }, [map, theme, basemap, commute])

  const settle = useCallback(() => {
    if (settledRef.current) return
    settledRef.current = true
    onSettledRef.current?.()
  }, [])

  // What the visitor is waiting to see: the layer the current view draws, once its data has been tiled.
  // The placeholder steps aside then, without waiting for any basemap tile.
  const awaited = showChoropleth ? (stateGeoJson ? SOURCE.states : null) : zctaGeoJson?.features.length ? SOURCE.zcta : null
  useEffect(() => {
    if (!map || settledRef.current) return
    if (!awaited) {
      // Nothing of ours to show yet, so the placeholder stays until the basemap has given the map something to draw.
      if (basemap !== 'pending') map.once('idle', settle)
      return () => { map.off('idle', settle) }
    }
    let frame = 0
    const check = () => {
      if (!map.getSource(awaited) || !map.isSourceLoaded(awaited)) return
      map.off('sourcedata', check)
      // One more frame, so the swap happens after the choropleth is painted and not merely tiled.
      frame = requestAnimationFrame(() => { frame = requestAnimationFrame(settle) })
    }
    map.on('sourcedata', check)
    check()
    return () => {
      map.off('sourcedata', check)
      cancelAnimationFrame(frame)
    }
  }, [map, awaited, basemap, settle])

  // The basemap waits for the camera to come to rest, so its low-zoom tiles are not fetched for a view about to change.
  useEffect(() => {
    if (!map || basemap !== 'pending') return
    const wake = () => startBasemapRef.current()
    if (!awaited) {
      wake()
      return
    }
    const cap = setTimeout(wake, BASEMAP_DEFER_CAP_MS)
    map.once('idle', wake)
    return () => {
      clearTimeout(cap)
      map.off('idle', wake)
    }
  }, [map, awaited, basemap])

  useEffect(() => {
    if (suppressPopup) interactionsRef.current?.popup.remove()
  }, [suppressPopup])

  useMapCamera(map, { focusZip, zctaGeoJson, stateGeoJson, selectedState, fitTarget, openZip: highlightedZip, inset })

  return (
    <>
      <div
        ref={containerRef}
        className="h-full w-full"
        data-testid="map"
        data-map-ready={map !== null}
        data-view={view.kind}
        data-basemap={basemap}
        data-polygon-count={zctaGeoJson?.features.length ?? 0}
        data-reach-count={reachable?.size ?? 0}
        data-field-count={fieldActive ? fieldEntries.length : 0}
        data-zoom={camera.zoom.toFixed(2)}
        data-center={camera.center}
        data-inset-bottom={inset?.bottom ?? 0}
        data-inset-right={inset?.right ?? 0}
      />
      {(basemap === 'failed' || tileTrouble) && (
        <p
          role="status"
          data-testid="basemap-notice"
          style={{ bottom: (inset?.bottom ?? 0) + 64 }}
          className="pointer-events-none absolute left-3 z-10 max-w-[16rem] rounded-lg border border-gray-300 bg-white/95 px-2.5 py-1.5 text-xs text-gray-800 shadow-md"
        >
          {basemap === 'failed' ? 'Base map unavailable. Results are shown on a plain background.' : 'Some base map tiles could not load.'}
        </p>
      )}
      {mapError && (
        <div role="alert" className="absolute inset-0 flex items-center justify-center bg-gray-100 p-6 text-center text-sm text-gray-700">
          {mapError}
        </div>
      )}
    </>
  )
}

export default memo(MapCanvas)
