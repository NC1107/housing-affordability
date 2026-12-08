import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clampCommuteMinutes,
  clearCommuteCache,
  describeCommuteLookup,
  lookupCommuteTimes,
  reachableZips,
  shardKey,
} from '../commute'

const shard = {
  '80202': { '80203': 8, '80401': 22, '80301': 38, '80501': 52 },
}

function mockFetch(handler: (url: string) => Response | Promise<Response>) {
  const fn = vi.fn((url: string) => Promise.resolve(handler(url)))
  vi.stubGlobal('fetch', fn)
  return fn
}

describe('commute lookup', () => {
  beforeEach(() => clearCommuteCache())
  afterEach(() => vi.unstubAllGlobals())

  it('shards by the first three digits of the work ZIP', () => {
    expect(shardKey('80202')).toBe('802')
  })

  it('fetches the shard once and caches it across work ZIPs in the same prefix', async () => {
    const fetchMock = mockFetch(() => Response.json({ ...shard, '80203': { '80202': 7 } }))
    const first = await lookupCommuteTimes('80202')
    const second = await lookupCommuteTimes('80203')
    expect(first.status).toBe('ready')
    expect(second.status).toBe('ready')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toMatch(/data\/commute\/802\.json$/)
  })

  it('includes the work ZIP itself at zero minutes', async () => {
    mockFetch(() => Response.json(shard))
    const lookup = await lookupCommuteTimes('80202')
    expect(lookup.status === 'ready' && lookup.times['80202']).toBe(0)
  })

  it('reports an unavailable shard on 404', async () => {
    mockFetch(() => new Response('not found', { status: 404 }))
    expect(await lookupCommuteTimes('99999')).toEqual({ status: 'unavailable' })
  })

  it('treats an HTML fallback page as an unavailable shard', async () => {
    mockFetch(() => new Response('<!doctype html>', { status: 200 }))
    expect(await lookupCommuteTimes('99999')).toEqual({ status: 'unavailable' })
  })

  it('reports a work ZIP that is missing from an existing shard', async () => {
    mockFetch(() => Response.json(shard))
    expect(await lookupCommuteTimes('80299')).toEqual({ status: 'no-work-zip' })
  })

  it('reports network errors without caching them', async () => {
    const fetchMock = mockFetch(() => {
      throw new TypeError('offline')
    })
    expect(await lookupCommuteTimes('80202')).toEqual({ status: 'error' })
    fetchMock.mockImplementation(() => Promise.resolve(Response.json(shard)))
    expect((await lookupCommuteTimes('80202')).status).toBe('ready')
  })
})

describe('reachableZips', () => {
  const times = { '80202': 0, '80203': 8, '80401': 22, '80301': 38, '80501': 52 }

  it('keeps ZIPs at or under the limit', () => {
    expect([...reachableZips(times, 30)].sort()).toEqual(['80202', '80203', '80401'])
    expect(reachableZips(times, 38).has('80301')).toBe(true)
    expect(reachableZips(times, 10).size).toBe(2)
  })
})

describe('clampCommuteMinutes', () => {
  it('snaps to the slider range and step', () => {
    expect(clampCommuteMinutes(3)).toBe(10)
    expect(clampCommuteMinutes(47)).toBe(45)
    expect(clampCommuteMinutes(90)).toBe(60)
    expect(clampCommuteMinutes(Number.NaN)).toBe(30)
  })
})

describe('describeCommuteLookup', () => {
  it('has a friendly message for every failure and none for success', () => {
    expect(describeCommuteLookup({ status: 'unavailable' }, '99999')).toContain('not available')
    expect(describeCommuteLookup({ status: 'no-work-zip' }, '99999')).toContain('99999')
    expect(describeCommuteLookup({ status: 'error' }, '99999')).toContain('Could not load')
    expect(describeCommuteLookup({ status: 'ready', times: {} }, '80202')).toBeNull()
  })
})
