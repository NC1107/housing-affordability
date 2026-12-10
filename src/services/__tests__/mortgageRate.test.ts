import { describe, expect, it, vi } from 'vitest'
import { handleMortgageRate } from '../../../functions/api/mortgage-rate'
import { parsePmmsCsv, readMortgageRate } from '../../shared/mortgageRate'
import bundled from '../../data/mortgageRate.json'
import { BUNDLED_MORTGAGE_RATE, fetchLiveMortgageRate, formatRateDate, marketRateFor, newerRate } from '../mortgageRate'

const CSV = `date,pmms30,pmms30p,pmms15,pmms15p,pmms51,pmms51p,pmms51m,pmms51spread
4/2/1971,7.33, ,,,,,,
11/19/2026,7.28,,6.66,,,,,
11/25/2026,7.21,,6.54,,,,,
12/3/2026,7.19,,6.5,,,,,
`

const csvResponse = (body: string, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/csv' } })
const get = () => new Request('https://affordzip.com/api/mortgage-rate')

describe('parsePmmsCsv', () => {
  it('takes the latest week with both the 30-year and 15-year averages', () => {
    expect(parsePmmsCsv(CSV)).toEqual({ rate30: 7.19, rate15: 6.5, asOf: '2026-12-03' })
  })

  it('does not depend on row order', () => {
    const [header, ...rows] = CSV.trim().split('\n')
    const shuffled = [header, ...rows.reverse()].join('\n')
    expect(parsePmmsCsv(shuffled)?.asOf).toBe('2026-12-03')
  })

  it('skips a trailing week that has no 30-year rate yet', () => {
    expect(parsePmmsCsv(`${CSV}12/10/2026,,,,,,,,\n`)?.asOf).toBe('2026-12-03')
  })

  it('leaves the 15-year rate null when the week has none', () => {
    expect(parsePmmsCsv('date,pmms30,pmms15\n12/3/2026,7.19,\n')).toEqual({ rate30: 7.19, rate15: null, asOf: '2026-12-03' })
  })

  it.each(['', 'not a csv', '<html>blocked</html>', 'date,other\n12/3/2026,7', 'date,pmms30\n12/3/2026,abc', 'date,pmms30\n12/3/2026,99'])('rejects %j', (csv) => {
    expect(parsePmmsCsv(csv)).toBeNull()
  })
})

describe('readMortgageRate', () => {
  it('accepts a well-formed rate and drops an implausible 15-year one', () => {
    expect(readMortgageRate({ rate30: 6.9, rate15: 6.1, asOf: '2026-12-03' })).toEqual({ rate30: 6.9, rate15: 6.1, asOf: '2026-12-03' })
    expect(readMortgageRate({ rate30: 6.9, rate15: 'x', asOf: '2026-12-03' })?.rate15).toBeNull()
  })

  it.each([null, 'x', {}, { rate30: 0, asOf: '2026-12-03' }, { rate30: 40, asOf: '2026-12-03' }, { rate30: 6.9, asOf: 'Dec 3' }, { rate30: 6.9, asOf: '2026-13-45' }])('rejects %j', (value) => {
    expect(readMortgageRate(value)).toBeNull()
  })
})

describe('mortgage rate function', () => {
  it('returns the latest rate with cache headers set in code', async () => {
    const fetchImpl = vi.fn(async (_url: string) => csvResponse(CSV))
    const res = await handleMortgageRate(get(), { fetch: fetchImpl as unknown as typeof fetch })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ rate30: 7.19, rate15: 6.5, asOf: '2026-12-03' })
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=21600, s-maxage=21600')
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(String(fetchImpl.mock.calls[0][0])).toBe('https://www.freddiemac.com/pmms/docs/PMMS_history.csv')
  })

  it('answers from the edge cache without contacting Freddie Mac again', async () => {
    const store = new Map<string, Response>()
    const cache = { match: async (request: Request) => store.get(request.url)?.clone(), put: async (request: Request, response: Response) => void store.set(request.url, response) }
    const fetchImpl = vi.fn(async () => csvResponse(CSV))
    const deps = { fetch: fetchImpl as unknown as typeof fetch, cache }
    await handleMortgageRate(get(), deps)
    const second = await handleMortgageRate(get(), deps)
    expect(await second.json()).toMatchObject({ rate30: 7.19 })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['an upstream error status', async () => csvResponse('nope', 503)],
    ['a network failure', async () => { throw new TypeError('network') }],
    ['an unexpected file', async () => csvResponse('<html>captcha</html>')],
  ])('answers 502 and caches nothing on %s', async (_name, fetchImpl) => {
    const res = await handleMortgageRate(get(), { fetch: fetchImpl as unknown as typeof fetch })
    expect(res.status).toBe(502)
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })

  it('rejects other methods without contacting Freddie Mac', async () => {
    const fetchImpl = vi.fn()
    const res = await handleMortgageRate(new Request('https://affordzip.com/api/mortgage-rate', { method: 'POST' }), { fetch: fetchImpl as unknown as typeof fetch })
    expect(res.status).toBe(405)
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('client rate', () => {
  it('ships a bundled survey figure the form can fall back on', () => {
    expect(readMortgageRate(bundled)).not.toBeNull()
    expect(BUNDLED_MORTGAGE_RATE.rate30).toBe(bundled.rate30)
  })

  it('returns the live rate, or null for any failure so the bundled one stays', async () => {
    const ok = async () => Response.json({ rate30: 7.0, rate15: 6.2, asOf: '2099-01-01' })
    expect(await fetchLiveMortgageRate(ok as unknown as typeof fetch)).toEqual({ rate30: 7, rate15: 6.2, asOf: '2099-01-01' })
    expect(await fetchLiveMortgageRate((async () => new Response('x', { status: 502 })) as unknown as typeof fetch)).toBeNull()
    expect(await fetchLiveMortgageRate((async () => Response.json({ rate30: 'x' })) as unknown as typeof fetch)).toBeNull()
    expect(await fetchLiveMortgageRate((async () => { throw new TypeError('offline') }) as unknown as typeof fetch)).toBeNull()
  })

  it('picks the newer survey and the rate that matches the loan term', () => {
    const old = { rate30: 7.2, rate15: 6.5, asOf: '2026-11-25' }
    const fresh = { rate30: 7.1, rate15: null, asOf: '2026-12-03' }
    expect(newerRate(old, fresh)).toBe(fresh)
    expect(newerRate(fresh, old)).toBe(fresh)
    expect(marketRateFor(old, 15)).toBe(6.5)
    expect(marketRateFor(fresh, 15)).toBe(7.1)
    expect(marketRateFor(old, 30)).toBe(7.2)
  })

  it('writes the survey date as the calendar day it names', () => {
    expect(formatRateDate('2026-12-03')).toBe('Dec 3, 2026')
  })
})
