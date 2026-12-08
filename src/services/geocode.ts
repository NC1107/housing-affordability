export interface GeocodeResult {
  lat: number
  lon: number
  zip: string | null
  matchedAddress: string
}

export type GeocodeOutcome =
  | { ok: true; result: GeocodeResult }
  | { ok: false; reason: 'no-match' | 'invalid' | 'unavailable' }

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
    const url = `${GEOCODE_ENDPOINT}?${new URLSearchParams({ address })}`
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(CLIENT_TIMEOUT_MS), credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (res.status === 404) return { ok: false, reason: 'no-match' }
    if (res.status === 400) return { ok: false, reason: 'invalid' }
    if (!res.ok) return { ok: false, reason: 'unavailable' }
    const body: unknown = await res.json()
    return isResult(body) ? { ok: true, result: body } : { ok: false, reason: 'unavailable' }
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
}
