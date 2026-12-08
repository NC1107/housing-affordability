import { useEffect, useRef } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { FocusZip } from '../types'
import { geometryBounds } from '../utils/geometry'
import type { FitTarget } from './types'

const FLY_DURATION_MS = 900
const NARROW_MAP_MAX_WIDTH = 640

// A fixed desktop padding eats a quarter of a phone-width map, so narrow maps fit edge to edge.
function fitPadding(map: MapLibreMap, desktop: number): number {
  return map.getContainer().clientWidth <= NARROW_MAP_MAX_WIDTH ? Math.min(desktop, 12) : desktop
}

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
}

export function useMapCamera(map: MapLibreMap | null, targets: CameraTargets): void {
  const { focusZip, zctaGeoJson, stateGeoJson, selectedState, fitTarget } = targets
  const lastFocus = useRef('')
  const lastState = useRef<string | null>(null)
  const lastFit = useRef('')

  useEffect(() => {
    if (!map || !focusZip) return
    const key = `${focusZip.zip}-${focusZip._t ?? 0}`
    if (key === lastFocus.current) return
    lastFocus.current = key

    const bounds = geometryBounds(featureWithProperty(zctaGeoJson, 'zip', focusZip.zip)?.geometry)
    if (bounds) map.fitBounds(bounds, { padding: fitPadding(map, 60), maxZoom: 13, duration: FLY_DURATION_MS })
    else map.flyTo({ center: [focusZip.lon, focusZip.lat], zoom: 10.5, duration: FLY_DURATION_MS })
  }, [map, focusZip, zctaGeoJson])

  useEffect(() => {
    if (!selectedState) lastState.current = null
    if (!map || !stateGeoJson || !selectedState || lastState.current === selectedState) return
    lastState.current = selectedState
    const bounds = geometryBounds(featureWithProperty(stateGeoJson, 'STUSPS', selectedState)?.geometry)
    if (bounds) map.fitBounds(bounds, { padding: fitPadding(map, 40), duration: FLY_DURATION_MS })
  }, [map, stateGeoJson, selectedState])

  useEffect(() => {
    if (!map || !fitTarget || fitTarget.key === lastFit.current) return
    lastFit.current = fitTarget.key
    map.fitBounds(fitTarget.bounds, { padding: fitPadding(map, 50), maxZoom: 11, duration: FLY_DURATION_MS })
  }, [map, fitTarget])
}
