import { lazy, memo, Suspense } from 'react'
import { deriveMapView, type FitTarget, type MapViewProps } from '../map/types'
import MapLegend from './MapLegend'

export type { FitTarget, MapViewProps }

const loadMapCanvas = () => import('../map/MapCanvas')
const MapCanvas = lazy(loadMapCanvas)

// Started at module evaluation so the map chunk downloads while the sidebar is still rendering.
void loadMapCanvas()

function MapView(props: MapViewProps) {
  const { showChoropleth, zctaGeoJson, zipMarkers, affordability, reachable } = props
  const tenure = props.tenure ?? affordability.tenure
  const { legend } = deriveMapView(showChoropleth, zctaGeoJson, zipMarkers.length)

  return (
    <div className="relative h-full w-full">
      <Suspense fallback={<div className="h-full w-full bg-gray-100" aria-hidden="true" />}>
        <MapCanvas {...props} />
      </Suspense>
      <MapLegend mode={legend} affordability={affordability} tenure={tenure} commuteActive={reachable !== null} />
    </div>
  )
}

export default memo(MapView)
