import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import type { FitTarget, MapViewProps } from '../map/types'
import MapLoadBoundary from './MapLoadBoundary'
import { importChunk } from '../utils/importChunk'
import StaticUsMap from './StaticUsMap'

export type { FitTarget, MapViewProps }

// React.lazy caches a rejected import for good, so every retry needs a lazy component of its own.
const createMapCanvas = () =>
  lazy(() => importChunk('map-loader', () => import('../map/loadMapCanvas')).then((module) => module.loadMapCanvas()))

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
  const [settled, setSettled] = useState(false)
  const handleSettled = useCallback(() => setSettled(true), [])
  const [attempt, setAttempt] = useState(0)
  const retry = useCallback(() => setAttempt((count) => count + 1), [])
  const MapCanvas = useMemo(createMapCanvas, [attempt])

  useEffect(() => {
    if (wanted) preconnectToTiles()
  }, [wanted])

  // The static map stays over the real one until it has drawn, so the screen never goes blank between them.
  return (
    <div className="relative h-full w-full">
      {wanted && (
        <MapLoadBoundary key={attempt} onRetry={retry}>
          <Suspense fallback={null}>
            <MapCanvas {...props} onSettled={handleSettled} />
          </Suspense>
        </MapLoadBoundary>
      )}
      {!settled && (
        <div className="pointer-events-none absolute inset-0">
          <StaticUsMap />
        </div>
      )}
    </div>
  )
}

export default memo(MapView)
