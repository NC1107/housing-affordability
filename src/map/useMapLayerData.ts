import { useEffect } from 'react'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { EMPTY_COLLECTION } from './constants'

export function useMapLayerData(
  map: MapLibreMap | null,
  sourceId: string,
  data: GeoJSON.FeatureCollection | null,
  enabled = true,
): void {
  useEffect(() => {
    if (!map) return
    ;(map.getSource(sourceId) as GeoJSONSource).setData(enabled && data ? data : EMPTY_COLLECTION)
  }, [map, sourceId, data, enabled])
}
