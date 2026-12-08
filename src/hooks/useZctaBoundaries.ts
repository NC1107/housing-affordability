import { useEffect, type Dispatch } from 'react'
import { loadZctaBoundaries } from '../services/housingData'
import type { AppAction } from '../state/appReducer'

/** Loads the ZIP polygons for a comma-separated list of state codes, or clears them for an empty list. */
export function useZctaBoundaries(statesKey: string, dispatch: Dispatch<AppAction>) {
  useEffect(() => {
    if (!statesKey) {
      dispatch({ type: 'ZCTA_CLEARED' })
      return
    }
    let cancelled = false
    dispatch({ type: 'ZCTA_LOADING' })
    Promise.all(statesKey.split(',').map((code) => loadZctaBoundaries(code))).then((results) => {
      if (cancelled) return
      const features = results.flatMap((r) => r?.features ?? [])
      dispatch({
        type: 'ZCTA_LOADED',
        geoJson: features.length ? { type: 'FeatureCollection', features } : null,
        error: results.some((r) => r === null)
          ? 'ZIP boundary data is missing for part of this area. Showing ZIP dots instead.'
          : null,
      })
    })
    return () => {
      cancelled = true
    }
  }, [statesKey, dispatch])
}
