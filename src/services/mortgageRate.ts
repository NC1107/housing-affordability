import bundled from '../data/mortgageRate.json'
import { readMortgageRate, type MortgageRate } from '../shared/mortgageRate'

export const MORTGAGE_RATE_ENDPOINT = '/api/mortgage-rate'
const CLIENT_TIMEOUT_MS = 6000

/** The survey figure shipped with the site, shown until (or unless) the live one arrives. */
export const BUNDLED_MORTGAGE_RATE: MortgageRate = readMortgageRate(bundled) ?? { rate30: 6.5, rate15: null, asOf: '2026-01-01' }

/** The newer of the two surveys: the bundled figure can be ahead of a cached live answer right after a deploy. */
export function newerRate(a: MortgageRate, b: MortgageRate): MortgageRate {
  return b.asOf > a.asOf ? b : a
}

/** The survey rate for a loan term; a 15-year loan falls back to the 30-year figure when the survey has none. */
export function marketRateFor(rate: MortgageRate, termYears: 15 | 30): number {
  return termYears === 15 ? rate.rate15 ?? rate.rate30 : rate.rate30
}

/** "Dec 3, 2026" for a survey date; the date is a calendar day, so it is read in UTC to keep it from shifting a day. */
export function formatRateDate(asOf: string): string {
  return new Date(`${asOf}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

/** Asks our own endpoint for the latest weekly average; any failure returns null and the bundled figure stays. */
export async function fetchLiveMortgageRate(fetchImpl: typeof fetch = fetch): Promise<MortgageRate | null> {
  try {
    const res = await fetchImpl(MORTGAGE_RATE_ENDPOINT, { signal: AbortSignal.timeout(CLIENT_TIMEOUT_MS), credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!res.ok) return null
    return readMortgageRate(await res.json())
  } catch {
    return null
  }
}

const listeners = new Set<() => void>()
let current: MortgageRate = BUNDLED_MORTGAGE_RATE
let requested = false

export const mortgageRateStore = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  },
  getSnapshot: () => current,
  /** Fetches the live figure once per page load. */
  request(fetchImpl?: typeof fetch) {
    if (requested) return
    requested = true
    void fetchLiveMortgageRate(fetchImpl).then((live) => {
      if (!live) return
      const next = newerRate(current, live)
      if (next === current) return
      current = next
      listeners.forEach((listener) => listener())
    })
  },
}

export function resetMortgageRateStoreForTests() {
  current = BUNDLED_MORTGAGE_RATE
  requested = false
  listeners.clear()
}
