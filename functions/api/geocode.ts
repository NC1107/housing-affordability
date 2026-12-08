import { cleanAddress } from '../../src/shared/address'

export { cleanAddress }

const CENSUS_URL = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress'
const BENCHMARK = 'Public_AR_Current'
const UPSTREAM_TIMEOUT_MS = 8000
const FOUND_TTL_SECONDS = 60 * 60 * 24 * 7
const MISSING_TTL_SECONDS = 60 * 60
const UNAVAILABLE_MESSAGE = 'The address service is not responding. Try a city or ZIP code instead.'

interface CensusMatch {
  coordinates?: { x?: unknown; y?: unknown }
  addressComponents?: { zip?: unknown }
  matchedAddress?: unknown
}

interface EdgeCache {
  match(request: Request): Promise<Response | undefined>
  put(request: Request, response: Response): Promise<void>
}

export interface GeocodeDeps {
  fetch: typeof fetch
  cache?: EdgeCache
  waitUntil?: (work: Promise<unknown>) => void
}

function reply(status: number, body: unknown, cacheSeconds = 0, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheSeconds > 0 ? `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds}` : 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    },
  })
}

const failure = (status: number, error: string, message: string, cacheSeconds = 0) => reply(status, { error, message }, cacheSeconds)

function readMatch(body: unknown): { lat: number; lon: number; zip: string | null; matchedAddress: string } | null {
  const matches = (body as { result?: { addressMatches?: unknown } } | null)?.result?.addressMatches
  if (!Array.isArray(matches) || matches.length === 0) return null
  const match = matches[0] as CensusMatch
  const lon = Number(match.coordinates?.x)
  const lat = Number(match.coordinates?.y)
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  const zip = typeof match.addressComponents?.zip === 'string' && /^\d{5}$/.test(match.addressComponents.zip) ? match.addressComponents.zip : null
  return { lat, lon, zip, matchedAddress: typeof match.matchedAddress === 'string' ? match.matchedAddress : '' }
}

// A broken cache must cost a lookup, never the answer.
async function readCache(cache: EdgeCache | undefined, key: Request): Promise<Response | undefined> {
  try {
    return await cache?.match(key)
  } catch {
    return undefined
  }
}

async function writeCache(cache: EdgeCache, key: Request, response: Response): Promise<void> {
  try {
    await cache.put(key, response)
  } catch {
    // The visitor already has the answer; losing the cached copy only costs a repeat lookup.
  }
}

/** Nothing here writes the address anywhere: no logging, and the only copy kept is the cached answer filed under the request URL. */
export async function handleGeocode(request: Request, deps: GeocodeDeps): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return reply(405, { error: 'method', message: 'Use GET.' }, 0, { Allow: 'GET, HEAD' })
  }
  const url = new URL(request.url)
  const address = cleanAddress(url.searchParams.get('address'))
  if (!address) return failure(400, 'invalid', 'Enter a street address with a number, or use a city or ZIP code instead.')

  const query = address.toLowerCase()
  const cacheKey = new Request(`${url.origin}${url.pathname}?${new URLSearchParams({ address: query })}`)
  const cached = await readCache(deps.cache, cacheKey)
  if (cached) return cached

  const upstream = new URL(CENSUS_URL)
  upstream.search = new URLSearchParams({ address: query, benchmark: BENCHMARK, format: 'json' }).toString()

  let body: unknown
  try {
    const res = await deps.fetch(upstream, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS), headers: { Accept: 'application/json' } })
    if (!res.ok) return failure(502, 'unavailable', UNAVAILABLE_MESSAGE)
    body = await res.json()
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
    return failure(timedOut ? 504 : 502, 'unavailable', UNAVAILABLE_MESSAGE)
  }

  const match = readMatch(body)
  if (!match && (body as { result?: unknown } | null)?.result === undefined) return failure(502, 'unavailable', UNAVAILABLE_MESSAGE)

  const response = match
    ? reply(200, match, FOUND_TTL_SECONDS)
    : failure(404, 'no-match', 'We could not find that address. Try a city or ZIP code instead.', MISSING_TTL_SECONDS)
  if (deps.cache) {
    const store = writeCache(deps.cache, cacheKey, response.clone())
    deps.waitUntil ? deps.waitUntil(store) : await store
  }
  return response
}

interface PagesContext {
  request: Request
  waitUntil: (work: Promise<unknown>) => void
}

function edgeCache(): EdgeCache | undefined {
  return (globalThis as { caches?: { default?: EdgeCache } }).caches?.default
}

// The runtime rejects a global fetch called without the global as `this`, so it cannot be passed around bare.
const upstreamFetch: typeof fetch = (input, init) => fetch(input, init)

const handle = ({ request, waitUntil }: PagesContext) => handleGeocode(request, { fetch: upstreamFetch, cache: edgeCache(), waitUntil })

// Pages sends GET here, and onRequest takes every other method so it gets our 405 with an Allow header instead of the static site's answer.
export const onRequestGet = handle

export const onRequest = handle
