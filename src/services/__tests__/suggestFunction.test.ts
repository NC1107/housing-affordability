import { describe, expect, it, vi } from 'vitest'
import { cleanStreetQuery } from '../../shared/address'
import { handleSuggest, readSuggestions, type SuggestDeps } from '../../../functions/api/suggest'

const feature = (properties: Record<string, unknown>, coordinates = [-77.03, 38.9]) => ({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties })

const PHOTON = {
  features: [
    feature({ name: 'K Street Northwest', postcode: '20526', city: 'Washington', state: 'District of Columbia', countrycode: 'US', type: 'street' }, [-77.0425, 38.9025]),
    feature({ name: 'Statue', street: 'Q Street Northwest', postcode: '20036', city: 'Washington', state: 'District of Columbia', countrycode: 'US', type: 'house' }),
    feature({ name: 'Eaton DC', housenumber: '1201', street: 'K Street Northwest', postcode: '20005', city: 'Washington', state: 'District of Columbia', countrycode: 'US', type: 'house' }, [-77.0284, 38.9027]),
    feature({ name: 'Eaton DC annex', housenumber: '1201', street: 'K Street Northwest', postcode: '20005', city: 'Washington', state: 'District of Columbia', countrycode: 'US', type: 'house' }),
    feature({ name: 'Shop', housenumber: '5', street: 'Rue de Rivoli', postcode: '75001', city: 'Paris', state: 'Ile-de-France', countrycode: 'FR', type: 'house' }),
    feature({ name: 'Washington', state: 'District of Columbia', countrycode: 'US', type: 'city' }),
  ],
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const get = (query: string) => new Request(`https://affordzip.com/api/suggest${query}`)
const deps = (fetchImpl: unknown, extra: Partial<SuggestDeps> = {}): SuggestDeps => ({ fetch: fetchImpl as typeof fetch, ...extra })

describe('cleanStreetQuery', () => {
  it('retries once when Photon sheds the request as busy', async () => {
    const fetchImpl = vi.fn().mockResolvedValueOnce(json({}, 503)).mockResolvedValueOnce(json(PHOTON))
    const res = await handleSuggest(get('?q=K+Street%2C+Washington+DC'), deps(fetchImpl))
    expect(res.status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('accepts a street with no number and tidies whitespace', () => {
    expect(cleanStreetQuery('  K  Street, Washington DC ')).toBe('K Street, Washington DC')
  })

  it.each([null, '', 'ab', '12345', 'a'.repeat(121), '<script>alert(1)</script>'])('rejects %j', (value) => {
    expect(cleanStreetQuery(value)).toBeNull()
  })
})

describe('readSuggestions', () => {
  it('keeps US streets and numbered addresses, drops the rest and repeats', () => {
    expect(readSuggestions(PHOTON)).toEqual([
      { label: 'K Street Northwest, Washington, DC', lat: 38.9025, lon: -77.0425, zip: null, kind: 'street' },
      { label: '1201 K Street Northwest, Washington, DC 20005', lat: 38.9027, lon: -77.0284, zip: '20005', kind: 'address' },
    ])
  })

  it('ignores a ZIP that is not five digits', () => {
    const body = { features: [feature({ housenumber: '9', street: 'Main St', postcode: 'L2M 5V2', city: 'Toronto', state: 'Ontario', countrycode: 'US', type: 'house' })] }
    expect(readSuggestions(body)[0]).toMatchObject({ zip: null, label: '9 Main St, Toronto' })
  })

  it.each([null, {}, { features: 'x' }])('returns nothing for %j', (body) => {
    expect(readSuggestions(body)).toEqual([])
  })
})

describe('suggest function', () => {
  it('asks Photon for US houses and streets with a named client and returns the cleaned list', async () => {
    const fetchImpl = vi.fn(async () => json(PHOTON))
    const res = await handleSuggest(get('?q=K+Street%2C+Washington+DC'), deps(fetchImpl))
    expect(res.status).toBe(200)
    expect((await res.json()).suggestions).toHaveLength(2)
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [URL, RequestInit]
    expect(url.origin + url.pathname).toBe('https://photon.komoot.io/api/')
    expect(url.searchParams.get('q')).toBe('k street, washington dc')
    expect(url.searchParams.getAll('layer')).toEqual(['house', 'street'])
    expect((init.headers as Record<string, string>)['User-Agent']).toMatch(/^AffordZip\//)
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
  })

  it('rejects a too short or unreadable query without calling Photon', async () => {
    const fetchImpl = vi.fn()
    expect((await handleSuggest(get('?q=ab'), deps(fetchImpl))).status).toBe(400)
    expect((await handleSuggest(get(''), deps(fetchImpl))).status).toBe(400)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('answers other methods with 405 and an Allow header', async () => {
    const res = await handleSuggest(new Request('https://affordzip.com/api/suggest?q=main', { method: 'POST' }), deps(vi.fn()))
    expect(res.status).toBe(405)
    expect(res.headers.get('Allow')).toBe('GET, HEAD')
  })

  it('does not cache failures and reports them as unavailable', async () => {
    const put = vi.fn()
    const cache = { match: async () => undefined, put }
    expect((await handleSuggest(get('?q=main+st'), deps(async () => json({}, 503), { cache }))).status).toBe(502)
    expect((await handleSuggest(get('?q=main+st'), deps(async () => json({ nope: true }), { cache }))).status).toBe(502)
    const timeout = Object.assign(new Error('slow'), { name: 'TimeoutError' })
    expect((await handleSuggest(get('?q=main+st'), deps(async () => Promise.reject(timeout), { cache }))).status).toBe(504)
    expect(put).not.toHaveBeenCalled()
  })

  it('serves a repeat from the cache without asking Photon again, whatever the letter case', async () => {
    const store = new Map<string, Response>()
    const cache = { match: async (request: Request) => store.get(request.url)?.clone(), put: async (request: Request, response: Response) => void store.set(request.url, response) }
    const fetchImpl = vi.fn(async () => json(PHOTON))
    await handleSuggest(get('?q=K+Street'), deps(fetchImpl, { cache }))
    const again = await handleSuggest(get('?q=k+street'), deps(fetchImpl, { cache }))
    expect(again.status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('caches an empty answer for a shorter time than a found one', async () => {
    const found = await handleSuggest(get('?q=k+street'), deps(async () => json(PHOTON)))
    const empty = await handleSuggest(get('?q=zzzzzz'), deps(async () => json({ features: [] })))
    const ttl = (res: Response) => Number(/s-maxage=(\d+)/.exec(res.headers.get('Cache-Control') ?? '')?.[1])
    expect(ttl(empty)).toBeLessThan(ttl(found))
  })
})
