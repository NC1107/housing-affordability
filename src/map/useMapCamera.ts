import { useEffect, useRef } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { FocusZip } from '../types'
import { geometryBounds } from '../utils/geometry'
import { CONTIGUOUS_US } from './constants'
import type { FitTarget, MapInset } from './types'

const FLY_DURATION_MS = 900
const NARROW_MAP_MAX_WIDTH = 640
// The breadcrumb and legend sit in a row along the top of a narrow map; a fit that ignored them would run under it.
const NARROW_OVERLAY_ROW_PX = 48

// A fixed desktop padding eats a quarter of a phone-width map, so narrow maps fit edge to edge.
function fitPadding(map: MapLibreMap, desktop: number, inset: MapInset) {
  const narrow = map.getContainer().clientWidth <= NARROW_MAP_MAX_WIDTH
  const base = narrow ? Math.min(desktop, 12) : desktop
  return { top: base + (narrow ? NARROW_OVERLAY_ROW_PX : 0), left: base, right: base + inset.right, bottom: base + inset.bottom }
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const NO_INSET: MapInset = { bottom: 0, right: 0 }

function featureWithProperty(
  collection: GeoJSON.FeatureCollection | null,
  property: string,
  value: string,
): GeoJSON.Feature | undefined {
  return collection?.features.find((f) => (f.properties as Record<string, unknown> | null)?.[property] === value)
}

interface CameraTargets {
  /** True once the static map has stepped aside; until then a flight would only cost frames nobody sees. */
  settled?: { readonly current: boolean }
  focusZip: FocusZip | null
  zctaGeoJson: GeoJSON.FeatureCollection | null
  stateGeoJson: GeoJSON.FeatureCollection | null
  selectedState: string | null
  fitTarget: FitTarget | null
  /** The ZIP whose card is open; a state or commute fit that arrives late must not pull the view away from it. */
  openZip?: string | null
  inset?: MapInset
}

type Reframe = (inset: MapInset, animate: boolean) => void

export function useMapCamera(map: MapLibreMap | null, targets: CameraTargets): void {
  const { focusZip, zctaGeoJson, stateGeoJson, selectedState, fitTarget, openZip = null } = targets
  const settledRef = targets.settled
  const duration = () => (reducedMotion() || (settledRef && !settledRef.current) ? 0 : FLY_DURATION_MS)
  const holdsOnZip = focusZip !== null && focusZip.zip === openZip
  const holdsRef = useRef(holdsOnZip)
  holdsRef.current = holdsOnZip
  const inset = targets.inset ?? NO_INSET
  const insetRef = useRef(inset)
  insetRef.current = inset
  const lastFocus = useRef('')
  const focusFramedByBounds = useRef(false)
  const lastState = useRef<string | null>(null)
  const lastFit = useRef('')
  // The last framing the app chose, so a sheet or drawer that opens or closes can frame it again for the visible part.
  const reframe = useRef<Reframe | null>(null)
  const visitorMoved = useRef(false)

  useEffect(() => {
    if (!map) return
    const markMoved = (event: { originalEvent?: unknown }) => {
      if (event.originalEvent) visitorMoved.current = true
    }
    map.on('dragstart', markMoved)
    map.on('zoomstart', markMoved)
    return () => {
      map.off('dragstart', markMoved)
      map.off('zoomstart', markMoved)
    }
  }, [map])

  function frame(action: Reframe) {
    visitorMoved.current = false
    reframe.current = action
    action(insetRef.current, true)
  }

  useEffect(() => {
    if (!map || !focusZip) return
    const key = `${focusZip.zip}-${focusZip._t ?? 0}`
    const bounds = geometryBounds(featureWithProperty(zctaGeoJson, 'zip', focusZip.zip)?.geometry)
    // Without outlines the first framing only centers on the point, so it is redone once the outline is there.
    const refine = key === lastFocus.current && !focusFramedByBounds.current && bounds !== null && !visitorMoved.current
    if (key === lastFocus.current && !refine) return
    lastFocus.current = key
    focusFramedByBounds.current = bounds !== null
    frame((i) => {
      if (bounds) map.fitBounds(bounds, { padding: fitPadding(map, 60, i), maxZoom: 13, duration: duration() })
      else map.flyTo({ center: [focusZip.lon, focusZip.lat], zoom: 10.5, duration: duration(), padding: fitPadding(map, 0, i) })
    })
  }, [map, focusZip, zctaGeoJson])

  useEffect(() => {
    if (!selectedState) lastState.current = null
    if (!map || !stateGeoJson || !selectedState || lastState.current === selectedState) return
    lastState.current = selectedState
    if (holdsRef.current) return
    const bounds = geometryBounds(featureWithProperty(stateGeoJson, 'STUSPS', selectedState)?.geometry)
    if (bounds) frame((i) => map.fitBounds(bounds, { padding: fitPadding(map, 40, i), duration: duration() }))
  }, [map, stateGeoJson, selectedState])

  useEffect(() => {
    if (!map || !fitTarget || fitTarget.key === lastFit.current) return
    lastFit.current = fitTarget.key
    if (holdsRef.current) return
    frame((i) => map.fitBounds(fitTarget.bounds, { padding: fitPadding(map, 50, i), maxZoom: 11, duration: duration() }))
  }, [map, fitTarget])

  const { bottom, right } = inset
  const framedInset = useRef<string | null>(null)
  useEffect(() => {
    if (!map) return
    const key = `${bottom}x${right}`
    const first = framedInset.current === null
    const unchanged = framedInset.current === key
    framedInset.current = key
    if (unchanged) return
    if (!reframe.current) {
      if ((bottom === 0 && right === 0) || visitorMoved.current) return
      reframe.current = (i, animate) => map.fitBounds(CONTIGUOUS_US, { padding: fitPadding(map, 10, i), duration: animate ? duration() : 0 })
      reframe.current(insetRef.current, false)
      return
    }
    // A visitor who has panned or zoomed since the last framing keeps their view.
    if (first || visitorMoved.current) return
    reframe.current(insetRef.current, true)
  }, [map, bottom, right])
}
