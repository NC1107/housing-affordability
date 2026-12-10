import { normalizeAddressText, type StreetSuggestion } from '../shared/address'

export interface GeocodeResult {
  lat: number
  lon: number
  zip: string | null
  matchedAddress: string
}

export type GeocodeOutcome =
  | { ok: true; result: GeocodeResult }
  | { ok: false; reason: 'no-match' | 'invalid' | 'unavailable' | 'network' }

export const GEOCODE_ENDPOINT = '/api/geocode'
const CLIENT_TIMEOUT_MS = 12_000

function isResult(value: unknown): value is GeocodeResult {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return Number.isFinite(v.lat) && Number.isFinite(v.lon) && (v.zip === null || typeof v.zip === 'string') && typeof v.matchedAddress === 'string'
}

/** Asks our own server to look up a street address; only the same-origin endpoint is contacted from the browser. */
export async function geocodeAddress(address: string, fetchImpl: typeof fetch = fetch): Promise<GeocodeOutcome> {
  try {
    const url = `${GEOCODE_ENDPOINT}?${new URLSearchParams({ address: normalizeAddressText(address) })}`
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(CLIENT_TIMEOUT_MS), credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (res.status === 404) return { ok: false, reason: 'no-match' }
    if (res.status === 400) return { ok: false, reason: 'invalid' }
    if (!res.ok) return { ok: false, reason: 'unavailable' }
    const body: unknown = await res.json()
    return isResult(body) ? { ok: true, result: body } : { ok: false, reason: 'unavailable' }
  } catch (error) {
    // A timeout means the service is slow; any other failed request means the visitor's connection is the likelier culprit.
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
    return { ok: false, reason: timedOut ? 'unavailable' : 'network' }
  }
}

export type { StreetSuggestion }

export const SUGGEST_ENDPOINT = '/api/suggest'
const SUGGEST_TIMEOUT_MS = 8_000
const SUGGEST_CACHE_LIMIT = 100

// A repeat of a query, as when backspacing over a character, costs no request.
const suggestCache = new Map<string, StreetSuggestion[]>()

function isSuggestion(value: unknown): value is StreetSuggestion {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return typeof v.label === 'string' && Number.isFinite(v.lat) && Number.isFinite(v.lon) && (v.zip === null || typeof v.zip === 'string') && (v.kind === 'address' || v.kind === 'street')
}

/** Street and address suggestions for what has been typed so far; an empty list when the service cannot answer, since suggestions are only a help. */
export async function suggestStreets(query: string, signal?: AbortSignal, fetchImpl: typeof fetch = fetch): Promise<StreetSuggestion[]> {
  const q = normalizeAddressText(query)
  const key = q.toLowerCase()
  const cached = suggestCache.get(key)
  if (cached) return cached
  try {
    const timeout = AbortSignal.timeout(SUGGEST_TIMEOUT_MS)
    const res = await fetchImpl(`${SUGGEST_ENDPOINT}?${new URLSearchParams({ q })}`, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    if (!res.ok) return []
    const body: unknown = await res.json()
    const list = (body as { suggestions?: unknown } | null)?.suggestions
    if (!Array.isArray(list)) return []
    const suggestions = list.filter(isSuggestion)
    if (suggestCache.size >= SUGGEST_CACHE_LIMIT) suggestCache.delete(suggestCache.keys().next().value as string)
    suggestCache.set(key, suggestions)
    return suggestions
  } catch {
    return []
  }
}

export function clearSuggestCache(): void {
  suggestCache.clear()
}
