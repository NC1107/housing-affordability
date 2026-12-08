import { useEffect, useRef } from 'react'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { diffFeatureStates } from '../utils/mapExpressions'

/**
 * Mirrors `desired` into one feature-state key of a source, writing only the ids that changed.
 * Paint expressions read feature-state, so a change repaints without rebuilding any expression or tile.
 */
export function useFeatureState<V>(
  map: MapLibreMap | null,
  source: string,
  key: string,
  desired: Map<string, V>,
): void {
  const applied = useRef<Map<string, V>>(new Map())

  useEffect(() => {
    if (!map) {
      applied.current = new Map()
      return
    }
    const { set, remove } = diffFeatureStates(applied.current, desired)
    for (const [id, value] of set) map.setFeatureState({ source, id }, { [key]: value })
    for (const id of remove) map.removeFeatureState({ source, id }, key)
    applied.current = desired
  }, [map, source, key, desired])
}
