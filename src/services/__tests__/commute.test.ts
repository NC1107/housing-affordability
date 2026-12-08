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

  it('keeps leading zeros in the shard key and tolerates short input', () => {
    expect(shardKey('00501')).toBe('005')
    expect(shardKey('01234')).toBe('012')
    expect(shardKey('12')).toBe('12')
    expect(shardKey('')).toBe('')
  })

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

  it('shares one request between concurrent lookups for the same shard', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    const fetchMock = mockFetch(async () => {
      await gate
      return Response.json(shard)
    })
    const lookups = [lookupCommuteTimes('80202'), lookupCommuteTimes('80202'), lookupCommuteTimes('80203')]
    release()
    const results = await Promise.all(lookups)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(results.map((r) => r.status)).toEqual(['ready', 'ready', 'no-work-zip'])
  })

  it('does not cache a failed in-flight request for concurrent callers', async () => {
    const fetchMock = mockFetch(() => {
      throw new TypeError('offline')
    })
    const results = await Promise.all([lookupCommuteTimes('80202'), lookupCommuteTimes('80202')])
    expect(results).toEqual([{ status: 'error' }, { status: 'error' }])
    expect(fetchMock).toHaveBeenCalledTimes(1)
    fetchMock.mockImplementation(() => Promise.resolve(Response.json(shard)))
    expect((await lookupCommuteTimes('80202')).status).toBe('ready')
  })

  it('reports a server error as retryable instead of caching it as a missing shard', async () => {
    const fetchMock = mockFetch(() => new Response('boom', { status: 500 }))
    expect(await lookupCommuteTimes('80202')).toEqual({ status: 'error' })
    fetchMock.mockImplementation(() => Promise.resolve(Response.json(shard)))
    expect((await lookupCommuteTimes('80202')).status).toBe('ready')
  })

  it.each([['an array', '[]'], ['null', 'null'], ['a string', '"oops"'], ['a number', '5']])('treats a shard that is %s as unavailable', async (_label, body) => {
    mockFetch(() => new Response(body, { status: 200 }))
    expect(await lookupCommuteTimes('80202')).toEqual({ status: 'unavailable' })
  })

  it.each([['an array', '[1,2]'], ['a string', '"abc"'], ['a number', '7']])('rejects work-ZIP times that are %s', async (_label, times) => {
    mockFetch(() => new Response(`{"80202": ${times}}`, { status: 200 }))
    expect((await lookupCommuteTimes('80202')).status).toBe('unavailable')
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

  it('includes a ZIP exactly at the limit and excludes one just past it', () => {
    expect(reachableZips({ a: 30 }, 30).has('a')).toBe(true)
    expect(reachableZips({ a: 30.01 }, 30).has('a')).toBe(false)
    expect(reachableZips({ a: 0 }, 10).has('a')).toBe(true)
  })

  it('never treats null, NaN or infinite times as reachable', () => {
    const bad = { n: null, nan: Number.NaN, inf: Infinity, ok: 5 } as unknown as Record<string, number>
    expect([...reachableZips(bad, 60)]).toEqual(['ok'])
  })

  it('returns an empty set for no times', () => {
    expect(reachableZips({}, 60).size).toBe(0)
  })
})

describe('clampCommuteMinutes', () => {
  it('snaps to the slider range and step', () => {
    expect(clampCommuteMinutes(3)).toBe(10)
    expect(clampCommuteMinutes(47)).toBe(45)
    expect(clampCommuteMinutes(90)).toBe(60)
    expect(clampCommuteMinutes(Number.NaN)).toBe(30)
    expect(clampCommuteMinutes(Infinity)).toBe(30)
    expect(clampCommuteMinutes(-Infinity)).toBe(30)
  })

  it('keeps on-step values and rounds midpoints up', () => {
    expect(clampCommuteMinutes(10)).toBe(10)
    expect(clampCommuteMinutes(60)).toBe(60)
    expect(clampCommuteMinutes(47.5)).toBe(50)
    expect(clampCommuteMinutes(-20)).toBe(10)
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
