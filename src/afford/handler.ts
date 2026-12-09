import { AffordDataError, AffordInputError, computeAffordAnswer, type AssetFetch } from './answer'
import { AFFORD_PARAMS, AFFORD_PATH, canonicalQuery, parseAffordParams } from './params'
import { SHELL_PATH, assemblePage, headline, renderAnswer, renderInputError } from './render'

export type AffordFormat = 'html' | 'json'

interface EdgeCache {
  match(request: Request): Promise<Response | undefined>
  put(request: Request, response: Response): Promise<void>
}

export interface AffordDeps {
  fetchAsset: AssetFetch
  cache?: EdgeCache
  waitUntil?: (work: Promise<unknown>) => void
}

/** Data and code change only on a deploy, so an hour bounds how long an old answer can linger at the edge. */
const OK_TTL_SECONDS = 60 * 60
const ERROR_TTL_SECONDS = 5 * 60

// The static _headers file does not apply to Function responses, so the page repeats the site's policy here.
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://cloudflareinsights.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
}

function reply(format: AffordFormat, status: number, body: string, ttl: number, extra: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': format === 'json' ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8',
      'Cache-Control': ttl > 0 ? `public, max-age=${ttl}, s-maxage=${ttl}` : 'no-store',
      ...(format === 'json' ? { 'X-Robots-Tag': 'noindex' } : {}),
      ...SECURITY_HEADERS,
      ...extra,
    },
  })
}

async function readShell(fetchAsset: AssetFetch): Promise<string | null> {
  try {
    const response = await fetchAsset(SHELL_PATH)
    return response.ok ? await response.text() : null
  } catch {
    return null
  }
}

async function inputError(format: AffordFormat, deps: AffordDeps, errors: string[]): Promise<Response> {
  if (format === 'json') {
    return reply('json', 400, JSON.stringify({ error: 'invalid', errors, parameters: AFFORD_PARAMS }, null, 2), ERROR_TTL_SECONDS)
  }
  return reply('html', 400, assemblePage(renderInputError(errors), await readShell(deps.fetchAsset)), ERROR_TTL_SECONDS)
}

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
    // The visitor already has the answer; losing the cached copy only costs a repeat computation.
  }
}

/** Nothing here logs or stores the inputs: the only copy kept is the cached answer filed under its canonical URL. */
export async function handleAfford(request: Request, deps: AffordDeps, format: AffordFormat): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return reply(format, 405, format === 'json' ? '{"error":"method","message":"Use GET."}' : 'Use GET.', 0, { Allow: 'GET, HEAD' })
  }
  const url = new URL(request.url)
  const parsed = parseAffordParams(url.searchParams)
  if (!parsed.ok) return inputError(format, deps, parsed.errors)

  const path = format === 'json' ? `${AFFORD_PATH}.json` : AFFORD_PATH
  const cacheKey = new Request(`${url.origin}${path}?${canonicalQuery(parsed.params)}`)
  const cached = await readCache(deps.cache, cacheKey)
  if (cached) return cached

  let response: Response
  try {
    const answer = await computeAffordAnswer(parsed, deps.fetchAsset)
    response = format === 'json'
      ? reply('json', 200, JSON.stringify({ headline: headline(answer), ...answer }, null, 2), OK_TTL_SECONDS)
      : reply('html', 200, assemblePage(renderAnswer(answer), await readShell(deps.fetchAsset)), OK_TTL_SECONDS)
  } catch (error) {
    if (error instanceof AffordInputError) return inputError(format, deps, error.errors)
    if (error instanceof AffordDataError) {
      const message = 'The housing data could not be read. Try again in a minute.'
      return reply(format, 503, format === 'json' ? JSON.stringify({ error: 'unavailable', message }) : message, 0, { 'Retry-After': '60' })
    }
    throw error
  }

  if (deps.cache) {
    const store = writeCache(deps.cache, cacheKey, response.clone())
    deps.waitUntil ? deps.waitUntil(store) : await store
  }
  return response
}
