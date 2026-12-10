import { PMMS_CSV_URL, parsePmmsCsv } from '../../src/shared/mortgageRate'

const UPSTREAM_TIMEOUT_MS = 8000
const MAX_CSV_BYTES = 2 * 1024 * 1024
// Freddie Mac publishes on Thursdays, so a few hours of staleness costs nothing and keeps the visit off their server.
const CACHE_SECONDS = 60 * 60 * 6

interface EdgeCache {
  match(request: Request): Promise<Response | undefined>
  put(request: Request, response: Response): Promise<void>
}

export interface MortgageRateDeps {
  fetch: typeof fetch
  cache?: EdgeCache
  waitUntil?: (work: Promise<unknown>) => void
}

// Function responses do not get public/_headers, so every header the site relies on is set here.
function reply(status: number, body: unknown, cacheSeconds: number, extra: Record<string, string> = {}): Response {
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

const unavailable = () => reply(502, { error: 'unavailable', message: 'The mortgage rate source is not responding.' }, 0)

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
    // The visitor already has the rate; a lost cached copy only costs another lookup.
  }
}

/** The latest weekly Freddie Mac average, parsed from their public history file. The page keeps a bundled figure for when this fails. */
export async function handleMortgageRate(request: Request, deps: MortgageRateDeps): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return reply(405, { error: 'method', message: 'Use GET.' }, 0, { Allow: 'GET, HEAD' })
  }
  const url = new URL(request.url)
  const cacheKey = new Request(`${url.origin}${url.pathname}`)
  const cached = await readCache(deps.cache, cacheKey)
  if (cached) return cached

  let csv: string
  try {
    const res = await deps.fetch(PMMS_CSV_URL, { signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS), headers: { Accept: 'text/csv' } })
    if (!res.ok) return unavailable()
    csv = await res.text()
  } catch {
    return unavailable()
  }
  if (csv.length > MAX_CSV_BYTES) return unavailable()

  const rate = parsePmmsCsv(csv)
  if (!rate) return unavailable()

  const response = reply(200, rate, CACHE_SECONDS)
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

const handle = ({ request, waitUntil }: PagesContext) => handleMortgageRate(request, { fetch: upstreamFetch, cache: edgeCache(), waitUntil })

export const onRequestGet = handle

export const onRequest = handle
