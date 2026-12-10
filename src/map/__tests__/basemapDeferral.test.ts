import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BASEMAP_DEFER_CAP_MS, BASEMAP_REST_MS, deferBasemapStart } from '../basemapDeferral'

function fakeMap() {
  const listeners = new Map<string, Set<() => void>>()
  const container = new EventTarget() as unknown as HTMLElement
  return {
    container,
    map: {
      once: (type: string, listener: () => void) => {
        const wrapped = () => {
          listeners.get(type)?.delete(wrapped)
          listener()
        }
        ;(listener as { wrapped?: () => void }).wrapped = wrapped
        listeners.set(type, (listeners.get(type) ?? new Set()).add(wrapped))
      },
      off: (type: string, listener: () => void) => {
        const wrapped = (listener as { wrapped?: () => void }).wrapped
        if (wrapped) listeners.get(type)?.delete(wrapped)
      },
      getContainer: () => container,
    },
    emit: (type: string) => [...(listeners.get(type) ?? [])].forEach((listener) => listener()),
  }
}

describe('deferBasemapStart', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('waits out a quiet stretch after the map is idle before loading the basemap', () => {
    const { map, emit } = fakeMap()
    const start = vi.fn()
    deferBasemapStart(map, start)
    emit('idle')
    vi.advanceTimersByTime(BASEMAP_REST_MS - 1)
    expect(start).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(start).toHaveBeenCalledTimes(1)
  })

  it('loads at once when the visitor touches the map', () => {
    const { map, container } = fakeMap()
    const start = vi.fn()
    deferBasemapStart(map, start)
    container.dispatchEvent(new Event('pointerdown'))
    expect(start).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(BASEMAP_DEFER_CAP_MS)
    expect(start).toHaveBeenCalledTimes(1)
  })

  it('still loads when the map never goes idle', () => {
    const { map } = fakeMap()
    const start = vi.fn()
    deferBasemapStart(map, start)
    vi.advanceTimersByTime(BASEMAP_DEFER_CAP_MS)
    expect(start).toHaveBeenCalledTimes(1)
  })

  it('does nothing once cancelled', () => {
    const { map, emit, container } = fakeMap()
    const start = vi.fn()
    const cancel = deferBasemapStart(map, start)
    emit('idle')
    cancel()
    container.dispatchEvent(new Event('wheel'))
    vi.advanceTimersByTime(BASEMAP_DEFER_CAP_MS * 2)
    expect(start).not.toHaveBeenCalled()
  })
})
