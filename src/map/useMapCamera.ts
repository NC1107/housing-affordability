import { useEffect, useRef } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { FocusZip } from '../types'
import { geometryBounds } from '../utils/geometry'
import type { FitTarget, MapInset } from './types'

const FLY_DURATION_MS = 900
const NARROW_MAP_MAX_WIDTH = 640

// A fixed desktop padding eats a quarter of a phone-width map, so narrow maps fit edge to edge.
function fitPadding(map: MapLibreMap, desktop: number, inset: MapInset) {
  const base = map.getContainer().clientWidth <= NARROW_MAP_MAX_WIDTH ? Math.min(desktop, 12) : desktop
  return { top: base, left: base, right: base + inset.right, bottom: base + inset.bottom }
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const duration = () => (reducedMotion() ? 0 : FLY_DURATION_MS)
const NO_INSET: MapInset = { bottom: 0, right: 0 }

function featureWithProperty(
  collection: GeoJSON.FeatureCollection | null,
  property: string,
  value: string,
): GeoJSON.Feature | undefined {
  return collection?.features.find((f) => (f.properties as Record<string, unknown> | null)?.[property] === value)
}

interface CameraTargets {
  focusZip: FocusZip | null
  zctaGeoJson: GeoJSON.FeatureCollection | null
  stateGeoJson: GeoJSON.FeatureCollection | null
  selectedState: string | null
  fitTarget: FitTarget | null
  inset?: MapInset
}

export function useMapCamera(map: MapLibreMap | null, targets: CameraTargets): void {
  const { focusZip, zctaGeoJson, stateGeoJson, selectedState, fitTarget } = targets
  const insetRef = useRef(targets.inset ?? NO_INSET)
  insetRef.current = targets.inset ?? NO_INSET
  const lastFocus = useRef('')
  const lastState = useRef<string | null>(null)
  const lastFit = useRef('')

  useEffect(() => {
    if (!map || !focusZip) return
    const key = `${focusZip.zip}-${focusZip._t ?? 0}`
    if (key === lastFocus.current) return
    lastFocus.current = key

    const bounds = geometryBounds(featureWithProperty(zctaGeoJson, 'zip', focusZip.zip)?.geometry)
    if (bounds) map.fitBounds(bounds, { padding: fitPadding(map, 60, insetRef.current), maxZoom: 13, duration: duration() })
    else map.flyTo({ center: [focusZip.lon, focusZip.lat], zoom: 10.5, duration: duration(), padding: fitPadding(map, 0, insetRef.current) })
  }, [map, focusZip, zctaGeoJson])

  useEffect(() => {
    if (!selectedState) lastState.current = null
    if (!map || !stateGeoJson || !selectedState || lastState.current === selectedState) return
    lastState.current = selectedState
    const bounds = geometryBounds(featureWithProperty(stateGeoJson, 'STUSPS', selectedState)?.geometry)
    if (bounds) map.fitBounds(bounds, { padding: fitPadding(map, 40, insetRef.current), duration: duration() })
  }, [map, stateGeoJson, selectedState])

  useEffect(() => {
    if (!map || !fitTarget || fitTarget.key === lastFit.current) return
    lastFit.current = fitTarget.key
    map.fitBounds(fitTarget.bounds, { padding: fitPadding(map, 50, insetRef.current), maxZoom: 11, duration: duration() })
  }, [map, fitTarget])
}
