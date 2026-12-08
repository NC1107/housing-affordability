import { lazy, memo, Suspense, useEffect } from 'react'
import type { FitTarget, MapViewProps } from '../map/types'
import StaticUsMap from './StaticUsMap'

export type { FitTarget, MapViewProps }

const MapCanvas = lazy(() => import('../map/loadMapCanvas').then((module) => module.loadMapCanvas()))

const TILE_HOST = 'https://tiles.openfreemap.org'

// Added only once the map is wanted, so a visit that never touches it makes no connection to the tile host.
function preconnectToTiles() {
  if (document.head.querySelector(`link[rel="preconnect"][href="${TILE_HOST}"]`)) return
  const link = document.createElement('link')
  link.rel = 'preconnect'
  link.href = TILE_HOST
  link.crossOrigin = 'anonymous'
  document.head.append(link)
}

interface MapViewComponentProps extends MapViewProps {
  /** False keeps the static map and downloads nothing; true loads the map library and its data. */
  wanted: boolean
}

function MapView({ wanted, ...props }: MapViewComponentProps) {
  useEffect(() => {
    if (wanted) preconnectToTiles()
  }, [wanted])

  return (
    <div className="relative h-full w-full">
      {wanted ? (
        <Suspense fallback={<StaticUsMap />}>
          <MapCanvas {...props} />
        </Suspense>
      ) : (
        <StaticUsMap />
      )}
    </div>
  )
}

export default memo(MapView)
