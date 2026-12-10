// The basemap adds many layers and their first draws, each of which blocks the main thread for a long frame on a
// slow device, while the choropleth already answers the visitor's question. It therefore waits for a quiet stretch
// after the choropleth has drawn, and comes at once when the visitor shows they are using the map.
// The wait stays short because a map without place names or coastlines reads as broken to a visitor.
export const BASEMAP_REST_MS = 1000
export const BASEMAP_DEFER_CAP_MS = 2500

const WAKING_EVENTS = ['pointerdown', 'wheel', 'keydown'] as const

interface MapEvents {
  once(type: 'idle', listener: () => void): unknown
  off(type: 'idle', listener: () => void): unknown
  getContainer(): HTMLElement
}

/** Calls `start` when the basemap may load, and returns a function that cancels the wait. */
export function deferBasemapStart(map: MapEvents, start: () => void): () => void {
  let rest: ReturnType<typeof setTimeout> | undefined
  const container = map.getContainer()
  const stop = () => {
    clearTimeout(rest)
    clearTimeout(cap)
    map.off('idle', onIdle)
    for (const type of WAKING_EVENTS) container.removeEventListener(type, wake)
  }
  const wake = () => {
    stop()
    start()
  }
  const onIdle = () => {
    rest = setTimeout(wake, BASEMAP_REST_MS)
  }
  const cap = setTimeout(wake, BASEMAP_DEFER_CAP_MS)
  map.once('idle', onIdle)
  for (const type of WAKING_EVENTS) container.addEventListener(type, wake, { passive: true })
  return stop
}
