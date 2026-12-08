import { useSyncExternalStore } from 'react'

export type LayoutMode = 'wide' | 'medium' | 'narrow'

/** Three columns from here up; below it the area column is a drawer, and under the medium line it is a sheet. */
export const WIDE_MIN_WIDTH = 1100
export const MEDIUM_MIN_WIDTH = 768

const WIDE_QUERY = `(min-width: ${WIDE_MIN_WIDTH}px)`
const MEDIUM_QUERY = `(min-width: ${MEDIUM_MIN_WIDTH}px)`

export function layoutModeFor(width: number): LayoutMode {
  if (width >= WIDE_MIN_WIDTH) return 'wide'
  return width >= MEDIUM_MIN_WIDTH ? 'medium' : 'narrow'
}

function subscribe(listener: () => void) {
  const queries = [window.matchMedia(WIDE_QUERY), window.matchMedia(MEDIUM_QUERY)]
  for (const query of queries) query.addEventListener('change', listener)
  return () => {
    for (const query of queries) query.removeEventListener('change', listener)
  }
}

function snapshot(): LayoutMode {
  if (window.matchMedia(WIDE_QUERY).matches) return 'wide'
  return window.matchMedia(MEDIUM_QUERY).matches ? 'medium' : 'narrow'
}

export function useLayoutMode(): LayoutMode {
  return useSyncExternalStore(subscribe, snapshot, () => 'wide' as const)
}
