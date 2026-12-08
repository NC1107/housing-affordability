import { useSyncExternalStore } from 'react'
import { useMediaQuery } from './useMediaQuery'

export type LayoutMode = 'wide' | 'medium' | 'narrow'

/** Three columns from here up; below it the area column is a drawer, and under the medium line it is a sheet. */
export const WIDE_MIN_WIDTH = 1100
export const MEDIUM_MIN_WIDTH = 768
/** A touch screen this short is a phone held sideways, however wide it is. */
export const SHORT_TOUCH_MAX_HEIGHT = 500

const WIDE_QUERY = `(min-width: ${WIDE_MIN_WIDTH}px)`
const MEDIUM_QUERY = `(min-width: ${MEDIUM_MIN_WIDTH}px)`
const SHORT_TOUCH_QUERY = `(pointer: coarse) and (max-height: ${SHORT_TOUCH_MAX_HEIGHT}px)`
const QUERIES = [WIDE_QUERY, MEDIUM_QUERY, SHORT_TOUCH_QUERY]

export function layoutModeFor(width: number, height: number, coarsePointer: boolean): LayoutMode {
  if (coarsePointer && height <= SHORT_TOUCH_MAX_HEIGHT) return 'narrow'
  if (width >= WIDE_MIN_WIDTH) return 'wide'
  return width >= MEDIUM_MIN_WIDTH ? 'medium' : 'narrow'
}

function subscribe(listener: () => void) {
  const queries = QUERIES.map((query) => window.matchMedia(query))
  for (const query of queries) query.addEventListener('change', listener)
  return () => {
    for (const query of queries) query.removeEventListener('change', listener)
  }
}

function snapshot(): LayoutMode {
  if (window.matchMedia(SHORT_TOUCH_QUERY).matches) return 'narrow'
  if (window.matchMedia(WIDE_QUERY).matches) return 'wide'
  return window.matchMedia(MEDIUM_QUERY).matches ? 'medium' : 'narrow'
}

export function useLayoutMode(): LayoutMode {
  return useSyncExternalStore(subscribe, snapshot, () => 'wide' as const)
}

const SIDE_DOCK_QUERY = `(orientation: landscape) and (max-height: ${SHORT_TOUCH_MAX_HEIGHT}px)`

/** A phone held sideways: the sheet docks to the right edge instead of covering the short map. */
export function useSideDockedSheet(): boolean {
  return useMediaQuery(SIDE_DOCK_QUERY)
}
