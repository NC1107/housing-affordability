import { describe, expect, it, vi } from 'vitest'
import { cleanAddress, handleGeocode, type GeocodeDeps } from '../../../functions/api/geocode'

const CENSUS_MATCH = {
  result: {
    addressMatches: [
      {
        coordinates: { x: -76.92836638093, y: 38.84505589808 },
        addressComponents: { zip: '20233', city: 'WASHINGTON', state: 'DC' },
        matchedAddress: '4600 SILVER HILL RD, WASHINGTON, DC, 20233',
      },
    ],
  },
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const get = (query: string) => new Request(`https://affordzip.com/api/geocode${query}`)

function deps(fetchImpl: typeof fetch, extra: Partial<GeocodeDeps> = {}): GeocodeDeps {
  return { fetch: fetchImpl, ...extra }
}

function memoryCache() {
  const store = new Map<string, Response>()
  const put = vi.fn(async (request: Request, response: Response) => void store.set(request.url, response))
  const cache = { match: async (request: Request) => store.get(request.url)?.clone(), put }
  return { cache, put }
}

describe('cleanAddress', () => {
  it('collapses whitespace and keeps ordinary street addresses', () => {
    expect(cleanAddress('  4600  Silver Hill Rd,  Washington DC ')).toBe('4600 Silver Hill Rd, Washington DC')
    expect(cleanAddress("1 O'Brien St #4, Boston")).toBe("1 O'Brien St #4, Boston")
  })

  it('folds curly apostrophes and allows parentheses and hash signs', () => {
    expect(cleanAddress('1 O\u2019Brien St, Boston')).toBe("1 O'Brien St, Boston")
    expect(cleanAddress('1 Main St (Rear) #2, Austin')).toBe('1 Main St (Rear) #2, Austin')
  })

  it('accepts exactly the maximum length and rejects one more character', () => {
    expect(cleanAddress('a'.repeat(118) + ' 1')).not.toBeNull()
    expect(cleanAddress('a'.repeat(119) + ' 1')).toBeNull()
  })

  it.each([null, '', 'abc', '12345', 'Main Street', '1 Main <script>', 'a'.repeat(120) + ' 1'])('rejects %j', (value) => {
    expect(cleanAddress(value)).toBeNull()
  })
})

describe('geocode function', () => {
  it('returns only the coordinates, ZIP and matched address', async () => {
    const fetchImpl = vi.fn(async () => json(CENSUS_MATCH))
    const res = await handleGeocode(get('?address=4600+Silver+Hill+Rd%2C+Washington+DC'), deps(fetchImpl as unknown as typeof fetch))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ lat: 38.84505589808, lon: -76.92836638093, zip: '20233', matchedAddress: '4600 SILVER HILL RD, WASHINGTON, DC, 20233' })
    expect(res.headers.get('Cache-Control')).toContain('public')
    expect(res.headers.get('Cache-Control')).toContain('s-maxage=')
  })

  it('asks the Census geocoder for the current public address ranges', async () => {
    const fetchImpl = vi.fn(async () => json(CENSUS_MATCH))
    await handleGeocode(get('?address=4600+Silver+Hill+Rd%2C+Washington+DC'), deps(fetchImpl as unknown as typeof fetch))
    const [target] = fetchImpl.mock.calls[0] as unknown as [URL]
    expect(target.origin + target.pathname).toBe('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress')
    expect(target.searchParams.get('benchmark')).toBe('Public_AR_Current')
    expect(target.searchParams.get('format')).toBe('json')
    expect(target.searchParams.get('address')).toBe('4600 silver hill rd, washington dc')
  })

  it('reports a missing ZIP as null so the page can fall back to the nearest ZIP', async () => {
    const noZip = { result: { addressMatches: [{ ...CENSUS_MATCH.result.addressMatches[0], addressComponents: { zip: '' } }] } }
    const res = await handleGeocode(get('?address=1+Main+St+Austin'), deps((async () => json(noZip)) as unknown as typeof fetch))
    expect((await res.json()).zip).toBeNull()
  })

  it.each(['POST', 'PUT', 'DELETE'])('rejects %s without contacting Census', async (method) => {
    const fetchImpl = vi.fn()
    const res = await handleGeocode(new Request('https://affordzip.com/api/geocode?address=1+Main+St', { method }), deps(fetchImpl as unknown as typeof fetch))
    expect(res.status).toBe(405)
    expect(res.headers.get('Allow')).toBe('GET, HEAD')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('rejects a missing or malformed address without contacting Census', async () => {
    const fetchImpl = vi.fn()
    for (const query of ['', '?address=', '?address=Austin', `?address=${'1'.repeat(200)}`]) {
      const res = await handleGeocode(get(query), deps(fetchImpl as unknown as typeof fetch))
      expect(res.status).toBe(400)
      expect(res.headers.get('Cache-Control')).toBe('no-store')
    }
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('answers 404 with a suggestion when Census finds no match, and lets that answer be cached briefly', async () => {
    const res = await handleGeocode(get('?address=99999+Nowhere+Ln'), deps((async () => json({ result: { addressMatches: [] } })) as unknown as typeof fetch))
    expect(res.status).toBe(404)
    expect((await res.json()).message).toMatch(/city or ZIP/)
    expect(res.headers.get('Cache-Control')).toContain('max-age=3600')
  })

  it('caches a no-match answer at the edge for the short time and serves it again without Census', async () => {
    const { cache, put } = memoryCache()
    const fetchImpl = vi.fn(async () => json({ result: { addressMatches: [] } }))
    const options = deps(fetchImpl as unknown as typeof fetch, { cache })
    const first = await handleGeocode(get('?address=99999+Nowhere+Ln'), options)
    expect(first.status).toBe(404)
    expect(put).toHaveBeenCalledTimes(1)
    const again = await handleGeocode(get('?address=99999+NOWHERE+Ln'), options)
    expect(again.status).toBe(404)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('treats HEAD like GET', async () => {
    const res = await handleGeocode(new Request('https://affordzip.com/api/geocode?address=4600+Silver+Hill+Rd', { method: 'HEAD' }), deps((async () => json(CENSUS_MATCH)) as unknown as typeof fetch))
    expect(res.status).toBe(200)
  })

  it('treats a throwing cache as a miss, on read and on write', async () => {
    const cache = { match: vi.fn(async () => { throw new Error('cache down') }), put: vi.fn(async () => { throw new Error('cache down') }) }
    const res = await handleGeocode(get('?address=4600+Silver+Hill+Rd%2C+Washington+DC'), deps((async () => json(CENSUS_MATCH)) as unknown as typeof fetch, { cache }))
    expect(res.status).toBe(200)
    expect(cache.put).toHaveBeenCalledTimes(1)
  })

  it('sends the same lowercase text upstream that it files in the cache', async () => {
    const { cache, put } = memoryCache()
    const fetchImpl = vi.fn(async () => json(CENSUS_MATCH))
    await handleGeocode(get('?address=4600+SILVER+Hill+Rd'), deps(fetchImpl as unknown as typeof fetch, { cache }))
    const [target] = fetchImpl.mock.calls[0] as unknown as [URL]
    const key = put.mock.calls[0][0] as Request
    expect(new URL(key.url).searchParams.get('address')).toBe(target.searchParams.get('address'))
    expect(target.searchParams.get('address')).toBe('4600 silver hill rd')
  })

  it.each([
    ['an error status', async () => json({}, 500), 502],
    ['an unreadable body', async () => new Response('<html>down</html>', { status: 200 }), 502],
    ['an unexpected shape', async () => json({ errors: ['x'] }), 502],
    ['a network failure', async () => { throw new TypeError('fetch failed') }, 502],
    ['a timeout', async () => { throw new DOMException('timed out', 'TimeoutError') }, 504],
  ])('treats %s as the service being down and never caches it', async (_name, fetchImpl, status) => {
    const res = await handleGeocode(get('?address=1+Main+St+Austin'), deps(fetchImpl as unknown as typeof fetch))
    expect(res.status).toBe(status)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
    expect((await res.json()).message).toMatch(/city or ZIP/)
  })

  it.each([
    ['an error status', async () => json({}, 500)],
    ['an unexpected shape', async () => json({ errors: ['x'] })],
    ['a network failure', async () => { throw new TypeError('fetch failed') }],
    ['a timeout', async () => { throw new DOMException('timed out', 'TimeoutError') }],
  ])('does not write %s to the edge cache', async (_name, fetchImpl) => {
    const { cache, put } = memoryCache()
    await handleGeocode(get('?address=1+Main+St+Austin'), deps(fetchImpl as unknown as typeof fetch, { cache }))
    expect(put).not.toHaveBeenCalled()
  })

  it('serves a repeat lookup from the edge cache without calling Census again', async () => {
    const store = new Map<string, Response>()
    const cache = {
      match: async (request: Request) => store.get(request.url)?.clone(),
      put: async (request: Request, response: Response) => void store.set(request.url, response),
    }
    const fetchImpl = vi.fn(async () => json(CENSUS_MATCH))
    const options = deps(fetchImpl as unknown as typeof fetch, { cache })
    await handleGeocode(get('?address=4600+Silver+Hill+Rd%2C+Washington+DC'), options)
    const again = await handleGeocode(get('?address=4600+SILVER+HILL+RD%2C++Washington+DC'), options)
    expect(again.status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('never writes the address to the console', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) => vi.spyOn(console, method))
    await handleGeocode(get('?address=4600+Silver+Hill+Rd%2C+Washington+DC'), deps((async () => json(CENSUS_MATCH)) as unknown as typeof fetch))
    await handleGeocode(get('?address=4600+Silver+Hill+Rd%2C+Washington+DC'), deps((async () => { throw new Error('down') }) as unknown as typeof fetch))
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    }
  })
})
