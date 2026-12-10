import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearSuggestCache, suggestStreets } from '../geocode'

const SUGGESTION = { label: 'K Street Northwest, Washington, DC', lat: 38.9, lon: -77.04, zip: null, kind: 'street' }
const answer = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch

beforeEach(clearSuggestCache)

describe('suggestStreets', () => {
  it('asks the same-origin endpoint with the tidied text and returns the list', async () => {
    const fetchImpl = answer({ suggestions: [SUGGESTION] })
    expect(await suggestStreets('  K   Street ', undefined, fetchImpl)).toEqual([SUGGESTION])
    expect(vi.mocked(fetchImpl).mock.calls[0][0]).toBe('/api/suggest?q=K+Street')
  })

  it('asks once for a repeated query, whatever its letter case', async () => {
    const fetchImpl = answer({ suggestions: [SUGGESTION] })
    await suggestStreets('K Street', undefined, fetchImpl)
    await suggestStreets('k street', undefined, fetchImpl)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('returns an empty list, and remembers nothing, when the service fails or answers oddly', async () => {
    expect(await suggestStreets('K Street', undefined, answer({}, 502))).toEqual([])
    expect(await suggestStreets('K Street', undefined, answer({ suggestions: 'x' }))).toEqual([])
    expect(await suggestStreets('K Street', undefined, vi.fn(async () => Promise.reject(new TypeError('offline'))) as unknown as typeof fetch)).toEqual([])
    const fetchImpl = answer({ suggestions: [SUGGESTION] })
    expect(await suggestStreets('K Street', undefined, fetchImpl)).toHaveLength(1)
  })

  it('drops entries that are not well formed', async () => {
    const fetchImpl = answer({ suggestions: [SUGGESTION, { label: 'x' }, null, { ...SUGGESTION, kind: 'poi' }] })
    expect(await suggestStreets('K Street', undefined, fetchImpl)).toEqual([SUGGESTION])
  })

  it('stops waiting when the caller aborts', async () => {
    const controller = new AbortController()
    const fetchImpl = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))))) as unknown as typeof fetch
    const pending = suggestStreets('K Street', controller.signal, fetchImpl)
    controller.abort()
    expect(await pending).toEqual([])
  })
})
