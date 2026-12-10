import { cleanStreetQuery, type StreetSuggestion } from '../../src/shared/address'
import { CLIENT_NAME, edgeCache, readCache, reply, upstreamFetch, writeCache, type EdgeCache } from '../../src/shared/edge'
import { STATE_NAMES } from '../../src/utils/stateNames'

// Photon is the OpenStreetMap search the Komoot team runs for as-you-type lookups; its policy asks for fair use and a named client.
const PHOTON_URL = 'https://photon.komoot.io/api/'
// The United States including Alaska, Hawaii and Puerto Rico; results from neighbouring countries inside the box are dropped below.
const US_BOUNDS = '-179.2,17.6,-64.5,71.5'
const FETCH_LIMIT = 10
const MAX_SUGGESTIONS = 5
const UPSTREAM_TIMEOUT_MS = 6000
// Photon's public instance sheds bursts with 503 or 429, and Cloudflare egress IPs are shared, so one short retry recovers most refusals.
const BUSY_STATUSES = new Set([429, 503])
const RETRY_DELAY_MS = 400
const FOUND_TTL_SECONDS = 60 * 60 * 24
const MISSING_TTL_SECONDS = 60 * 60
const UNAVAILABLE_MESSAGE = 'Address suggestions are not available right now.'

const STATE_CODES = new Map(Object.entries(STATE_NAMES).map(([code, name]) => [name.toLowerCase(), code]))

interface PhotonProperties {
  name?: unknown
  housenumber?: unknown
  street?: unknown
  postcode?: unknown
  city?: unknown
  state?: unknown
  countrycode?: unknown
  type?: unknown
}

export interface SuggestDeps {
  fetch: typeof fetch
  cache?: EdgeCache
  waitUntil?: (work: Promise<unknown>) => void
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

function placeSuffix(p: PhotonProperties): string {
  const state = text(p.state)
  const code = STATE_CODES.get(state.toLowerCase()) ?? (state.length === 2 ? state.toUpperCase() : '')
  return [text(p.city), code].filter(Boolean).join(', ')
}

function toSuggestion(feature: unknown): StreetSuggestion | null {
  const { geometry, properties: p } = (feature ?? {}) as { geometry?: { coordinates?: unknown[] }; properties?: PhotonProperties }
  if (!p || text(p.countrycode).toUpperCase() !== 'US') return null
  const lon = Number(geometry?.coordinates?.[0])
  const lat = Number(geometry?.coordinates?.[1])
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  const where = placeSuffix(p)
  if (p.type === 'street' && text(p.name)) {
    return { label: [text(p.name), where].filter(Boolean).join(', '), lat, lon, zip: null, kind: 'street' }
  }
  const number = text(p.housenumber)
  const street = text(p.street)
  if (p.type !== 'house' || !number || !street) return null
  const zip = /^\d{5}$/.test(text(p.postcode)) ? text(p.postcode) : null
  const line = [`${number} ${street}`, where].filter(Boolean).join(', ')
  return { label: zip ? `${line} ${zip}` : line, lat, lon, zip, kind: 'address' }
}

/** Streets and numbered addresses in the United States, in Photon's order, without repeats. Points of interest with no number are dropped. */
export function readSuggestions(body: unknown): StreetSuggestion[] {
  const features = (body as { features?: unknown } | null)?.features
  if (!Array.isArray(features)) return []
  const seen = new Set<string>()
  const found: StreetSuggestion[] = []
  for (const feature of features) {
    const suggestion = toSuggestion(feature)
    if (!suggestion || seen.has(suggestion.label)) continue
    seen.add(suggestion.label)
    found.push(suggestion)
  }
  return found.slice(0, MAX_SUGGESTIONS)
}

/** The typed text goes only to Photon and is kept nowhere but the cached answer filed under the request URL. */
export async function handleSuggest(request: Request, deps: SuggestDeps): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return reply(405, { error: 'method', message: 'Use GET.' }, 0, { Allow: 'GET, HEAD' })
  }
  const url = new URL(request.url)
  const query = cleanStreetQuery(url.searchParams.get('q'))
  if (!query) return reply(400, { error: 'invalid', message: 'Type at least three characters of a street address.' })

  const key = query.toLowerCase()
  const cacheKey = new Request(`${url.origin}${url.pathname}?${new URLSearchParams({ q: key })}`)
  const cached = await readCache(deps.cache, cacheKey)
  if (cached) return cached

  const upstream = new URL(PHOTON_URL)
  upstream.search = new URLSearchParams({ q: key, limit: String(FETCH_LIMIT), lang: 'en', bbox: US_BOUNDS }).toString()
  upstream.searchParams.append('layer', 'house')
  upstream.searchParams.append('layer', 'street')

  let body: unknown
  try {
    const ask = () => deps.fetch(upstream, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS), headers: { Accept: 'application/json', 'User-Agent': CLIENT_NAME } })
    let res = await ask()
    if (BUSY_STATUSES.has(res.status)) {
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS))
      res = await ask()
    }
    if (!res.ok) return reply(502, { error: 'unavailable', message: UNAVAILABLE_MESSAGE })
    body = await res.json()
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
    return reply(timedOut ? 504 : 502, { error: 'unavailable', message: UNAVAILABLE_MESSAGE })
  }
  if (!Array.isArray((body as { features?: unknown } | null)?.features)) return reply(502, { error: 'unavailable', message: UNAVAILABLE_MESSAGE })

  const suggestions = readSuggestions(body)
  const response = reply(200, { suggestions }, suggestions.length > 0 ? FOUND_TTL_SECONDS : MISSING_TTL_SECONDS)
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

const handle = ({ request, waitUntil }: PagesContext) => handleSuggest(request, { fetch: upstreamFetch, cache: edgeCache(), waitUntil })

// onRequest takes every method so a stray POST gets our 405 with an Allow header instead of the static site's answer.
export const onRequestGet = handle

export const onRequest = handle
