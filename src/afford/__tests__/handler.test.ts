import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { readHousingData } from '../../data/housingFile'
import { isThinFor } from '../../shared/dataContract'
import { getHousingBudget } from '../../services/budget'
import { DEFAULT_AFFORDABILITY } from '../../services/defaults'
import { resolveLocalCosts, withLocalCosts } from '../../services/localCosts'
import { getPriceLimits } from '../../services/mortgage'
import { classifyEntries } from '../../services/tiers'
import type { AffordabilityInputs } from '../../types'
import { handleAfford } from '../handler'
import { SHELL_MARKERS } from '../render'
import { shippedAssets } from './assets'

const fetchAsset = shippedAssets()
const url = (path: string, query: string) => new Request(`https://affordzip.com${path}?${query}`)

const call = (query: string, format: 'html' | 'json' = 'json') =>
  handleAfford(url(format === 'json' ? '/afford.json' : '/afford', query), { fetchAsset }, format)

const round1000 = (value: number) => Math.round(value / 1000) * 1000

interface Case {
  name: string
  query: string
  inputs: Partial<AffordabilityInputs>
  scope: (zip: { state?: string; zip: string }) => boolean
  costState: string
}

const metros = JSON.parse(readFileSync(join(process.cwd(), 'build-data', 'metros.json'), 'utf8')) as Array<{ slug: string; zips: string[] }>
const denverZips = new Set(metros.find((metro) => metro.slug === 'denver-co')!.zips)

const CASES: Case[] = [
  {
    name: 'MD $95k single buy with $40k cash',
    query: 'income=95000&state=MD&filing=single&mode=buy&cash=40000',
    inputs: { annualIncome: 95000, residenceState: 'MD', cashForDownPayment: 40000 },
    scope: (zip) => zip.state === 'MD',
    costState: 'MD',
  },
  {
    name: 'Denver CO $160k married buy',
    query: 'income=160000&state=CO&filing=married&mode=buy&metro=denver-co',
    inputs: { annualIncome: 160000, residenceState: 'CO', filingStatus: 'married_joint' },
    scope: (zip) => denverZips.has(zip.zip),
    costState: 'CO',
  },
  {
    name: 'TX $75k rent',
    query: 'income=75000&state=TX&filing=single&mode=rent',
    inputs: { annualIncome: 75000, residenceState: 'TX', tenure: 'rent' },
    scope: (zip) => zip.state === 'TX',
    costState: 'TX',
  },
]

describe('the answer equals what the app services compute', () => {
  const { meta, records } = readHousingData()

  it.each(CASES)('$name', async ({ query, inputs: overrides, scope, costState }) => {
    const inputs: AffordabilityInputs = { ...DEFAULT_AFFORDABILITY, ...overrides }
    const entries = withLocalCosts(records.filter((r) => (r.medianHomeValue !== null || r.medianRent !== null) && scope(r)), meta.localCosts)
    const { tierByZip, counts } = classifyEntries(entries, inputs)
    const budget = getHousingBudget(inputs)!
    const limits = getPriceLimits(inputs, resolveLocalCosts({ state: costState }, meta.localCosts))
    const kind = inputs.tenure === 'rent' ? 'rent' : 'value'
    const cheapest = entries
      .filter((e) => tierByZip.get(e.zip) === 'affordable' && !isThinFor(e.quality, kind))
      .sort((a, b) => (kind === 'rent' ? a.medianRent! - b.medianRent! : a.medianHomeValue! - b.medianHomeValue!) || a.zip.localeCompare(b.zip))
      .slice(0, 10)
      .map((e) => e.zip)

    const response = await call(query)
    expect(response.status).toBe(200)
    const answer = await response.json()

    expect(answer.takeHome.monthly).toBe(Math.round(budget.takeHome.takeHomeMonthly))
    expect(answer.takeHome.annual).toBe(Math.round(budget.takeHome.takeHomeAnnual))
    expect(answer.budget.comfortableMonthly).toBe(Math.round(budget.comfortableMonthly))
    expect(answer.budget.lenderMaxMonthly).toBe(Math.round(budget.lenderMaxMonthly))
    if (inputs.tenure === 'buy') {
      expect(answer.budget.comfortablePrice).toBe(round1000(limits!.comfortable))
      expect(answer.budget.lenderMaxPrice).toBe(round1000(limits!.lender))
    } else {
      expect(answer.budget.comfortablePrice).toBeNull()
    }
    expect(answer.counts).toEqual({
      affordable: counts.affordable,
      stretch: counts.stretch,
      overBudget: counts.unaffordable,
      thinData: counts.thin,
      thinDataWithinBudget: counts.thinFit,
    })
    expect(answer.scope.zipsWithData).toBe(counts.withData)
    expect(answer.cheapestAffordable.map((zip: { zip: string }) => zip.zip)).toEqual(cheapest)
    expect(answer.counts.affordable).toBeGreaterThan(0)
  })
})

describe('JSON answer', () => {
  it('has the documented shape and headers', async () => {
    const response = await call('income=95000&state=MD&filing=single&mode=buy&cash=40000')
    expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8')
    expect(response.headers.get('Cache-Control')).toMatch(/^public, max-age=\d+/)
    const answer = await response.json()
    expect(Object.keys(answer)).toEqual(['headline', 'inputs', 'notes', 'assumptions', 'takeHome', 'budget', 'scope', 'counts', 'cheapestAffordable', 'data', 'links'])
    expect(answer.inputs).toEqual({ income: 95000, state: 'MD', filing: 'single', mode: 'buy', cash: 40000, rate: 6.5, debts: 0, rent: null, zip: null, metro: null })
    expect(answer.cheapestAffordable).toHaveLength(10)
    expect(answer.cheapestAffordable[0]).toEqual({
      zip: expect.stringMatching(/^\d{5}$/),
      name: expect.stringContaining(', MD'),
      state: 'MD',
      medianHomeValue: expect.any(Number),
      medianRent: expect.anything(),
      estimatedMonthlyCost: expect.any(Number),
    })
    expect(answer.links.page).toBe('https://affordzip.com/afford?income=95000&state=MD&filing=single&mode=buy&cash=40000')
    expect(answer.links.json).toContain('/afford.json?income=95000')
    expect(answer.links.map).toMatch(/^https:\/\/affordzip\.com\/#.*inc=95000.*fst=MD.*view=state.*state=MD/)
    expect(answer.data.vintages).toMatch(/Census/)
  })

  it('carries the same inputs into the app share-link format', async () => {
    const answer = await (await call('income=160000&state=CO&filing=married&mode=buy&cash=60000&debts=400&rate=7&zip=80202')).json()
    const hash = new URLSearchParams(new URL(answer.links.map).hash.slice(1))
    expect(Object.fromEntries(hash)).toMatchObject({ inc: '160000', fst: 'CO', fil: 'married', cash: '60000', debt: '400', rate: '7', cur: '80202', view: 'state', state: 'CO' })
  })

  it('answers identically for identical inputs, however they are spelled', async () => {
    const a = await (await call('income=95000&state=MD&filing=single&mode=buy&cash=40000')).text()
    const b = await (await call('cash=$40k&mode=buy&state=md&income=95,000&utm=x')).text()
    expect(a).toBe(b)
  })

  it('applies the local income tax of the current ZIP', async () => {
    const without = await (await call('income=95000&state=MD')).json()
    const withZip = await (await call('income=95000&zip=21201')).json()
    expect(withZip.inputs.zip).toBe('21201')
    expect(withZip.takeHome.localTax).toBeGreaterThan(0)
    expect(withZip.takeHome.monthly).toBeLessThan(without.takeHome.monthly)
  })
})

describe('HTML answer without JavaScript', () => {
  let html = ''
  let answer: Awaited<ReturnType<typeof readAnswer>>
  const readAnswer = async () => (await call('income=95000&state=MD&filing=single&mode=buy&cash=40000')).json()

  beforeAll(async () => {
    answer = await readAnswer()
    const response = await call('income=95000&state=MD&filing=single&mode=buy&cash=40000', 'html')
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8')
    html = await response.text()
  })

  it('states the headline numbers in the markup itself', () => {
    expect(html).toContain(`$${answer.takeHome.monthly.toLocaleString('en-US')} a month`)
    expect(html).toContain(`$${answer.budget.comfortablePrice.toLocaleString('en-US')}`)
    expect(html).toContain(`$${answer.budget.lenderMaxPrice.toLocaleString('en-US')}`)
    for (const count of [answer.counts.affordable, answer.counts.stretch, answer.counts.overBudget, answer.counts.thinData]) {
      expect(html).toContain(`>${count.toLocaleString('en-US')}<`)
    }
    expect(html).toContain(answer.cheapestAffordable[0].zip)
  })

  it('has a title, description with the numbers, canonical, robots and the map link', () => {
    expect(html).toContain('<title>Home price you can afford on $95,000 in Maryland | AffordZip</title>')
    expect(html).toMatch(/<meta name="description" content="[^"]*\$244,000[^"]*\$448,000/)
    expect(html).toContain('<link rel="canonical" href="https://affordzip.com/afford?income=95000&amp;state=MD&amp;filing=single&amp;mode=buy&amp;cash=40000">')
    expect(html).toContain('<meta name="robots" content="index, follow">')
    expect(html).toMatch(/<a href="\/#[^"]*inc=95000[^"]*" data-testid="afford-map-link">Open this on the map<\/a>/)
    expect(html).toContain('href="/methodology"')
    expect(html).toContain('<html lang="en">')
  })

  it('keeps unusual combinations out of search indexes', async () => {
    const odd = await (await call('income=87000&state=MD&rate=7.25&debts=350', 'html')).text()
    expect(odd).toContain('<meta name="robots" content="noindex, follow">')
  })

  it('links the metro guide when a metro is given', async () => {
    const page = await (await call('income=160000&state=CO&filing=married&metro=denver-co', 'html')).text()
    expect(page).toContain('href="/metro/denver-co"')
    expect(page).toContain('in the Denver metro')
  })

  it('escapes the text it echoes and drops it into the site template when one exists', async () => {
    const shell = `<html><head><title>${SHELL_MARKERS.title} | AffordZip</title><meta name="robots" content="noindex, follow, ${SHELL_MARKERS.robots}"></head><body>${SHELL_MARKERS.main}</body></html>`
    const response = await handleAfford(url('/afford', 'income=95000'), { fetchAsset: async (path) => (path === '/afford-shell' ? new Response(shell) : fetchAsset(path)) }, 'html')
    const page = await response.text()
    expect(page).toContain('<body>\n<div data-testid="afford-page">')
    expect(page).not.toContain('AFFORD_SHELL')
  })
})

describe('bad input and failures', () => {
  it('answers 400 with the valid parameters as HTML and JSON', async () => {
    const html = await call('income=abc&state=ZZ', 'html')
    expect(html.status).toBe(400)
    const body = await html.text()
    expect(body).toContain('income must be a dollar amount')
    for (const name of ['income', 'state', 'filing', 'mode', 'cash', 'rate', 'debts', 'rent', 'zip', 'metro']) expect(body).toContain(`<code>${name}</code>`)
    expect(body).toContain('noindex')

    const json = await call('income=abc')
    expect(json.status).toBe(400)
    expect(await json.json()).toMatchObject({ error: 'invalid', errors: [expect.stringContaining('income')], parameters: expect.any(Array) })
  })

  it('answers 400 for a ZIP or metro the data does not have', async () => {
    expect((await call('income=95000&zip=00001')).status).toBe(400)
    expect((await call('income=95000&metro=nowhere-xx')).status).toBe(400)
  })

  it('answers 503 without caching when a data file cannot be read', async () => {
    const response = await handleAfford(url('/afford.json', 'income=95000'), { fetchAsset: async () => new Response('', { status: 500 }) }, 'json')
    expect(response.status).toBe(503)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })

  it('rejects other methods and does not log inputs', async () => {
    const log = vi.spyOn(console, 'log')
    const post = await handleAfford(new Request('https://affordzip.com/afford?income=95000', { method: 'POST' }), { fetchAsset }, 'html')
    expect(post.status).toBe(405)
    expect(post.headers.get('Allow')).toBe('GET, HEAD')
    await call('income=95000')
    expect(log).not.toHaveBeenCalled()
  })

  it('serves a repeat from the edge cache under the canonical URL', async () => {
    const store = new Map<string, Response>()
    const cache = { match: async (request: Request) => store.get(request.url)?.clone(), put: async (request: Request, response: Response) => void store.set(request.url, response) }
    const counting = vi.fn(fetchAsset)
    await handleAfford(url('/afford.json', 'income=95000&state=TX'), { fetchAsset: counting, cache }, 'json')
    const calls = counting.mock.calls.length
    await handleAfford(url('/afford.json', 'state=tx&income=$95k&x=1'), { fetchAsset: counting, cache }, 'json')
    expect(counting.mock.calls.length).toBe(calls)
    expect([...store.keys()]).toEqual(['https://affordzip.com/afford.json?income=95000&filing=single&mode=buy&state=TX'.replace('filing=single&mode=buy&state=TX', 'state=TX&filing=single&mode=buy')])
  })
})
