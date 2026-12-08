import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findWorkLocation, housingStore, joinNames, requestNational, requestSearch, requestStates, requestTiers, retryFailedData } from '../housingData'
import { readHousingData } from '../../data/housingFile'
import { classifyEntries, groupByState, summarizeStates } from '../tiers'
import { DEFAULT_AFFORDABILITY } from '../defaults'

const DATA_DIR = join(process.cwd(), 'public', 'data')
const requested: string[] = []

function installFetch(failing: RegExp | null = null) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      requested.push(input)
      if (failing?.test(input)) return new Response('missing', { status: 404 })
      return new Response(readFileSync(join(DATA_DIR, input.replace(/^\/data\//, ''))), { status: 200 })
    }),
  )
}

const files = () => requested.map((url) => url.split('/').pop()!.split('.')[0])

beforeEach(() => {
  requested.length = 0
  housingStore.reset()
  installFetch()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('housing data store', () => {
  it('loads only the national file for the first view', async () => {
    await requestNational()
    expect(files()).toEqual(['national'])
    const { national } = housingStore.getSnapshot()
    expect(national?.stats.zipCount).toBeGreaterThan(30000)
    expect(national?.meta.localCosts).toBeDefined()
  })

  it('loads a state file once, however many callers ask, and resolves local costs on its entries', async () => {
    await Promise.all([requestStates(['CO']), requestStates(['CO'])])
    expect(files().filter((name) => name === 'CO')).toHaveLength(1)
    const entries = housingStore.getSnapshot().shards.get('CO')!
    expect(entries.length).toBeGreaterThan(300)
    expect(entries.every((e) => e.state === 'CO' && typeof e.annualInsurance === 'number' && typeof e.propertyTaxRate === 'number')).toBe(true)
  })

  it('validates a work ZIP by fetching just its own state file', async () => {
    const location = await findWorkLocation('80202')
    expect(location).toMatchObject({ zip: '80202', state: 'CO' })
    expect(files().sort()).toEqual(['CO', 'national'])
    expect(await findWorkLocation('00000')).toBeNull()
  })

  it('records a failed file instead of throwing, and never retries it by itself', async () => {
    installFetch(/\/CO\./)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await requestStates(['CO'])
    await requestStates(['CO'])
    expect(housingStore.getSnapshot().failed.has('state:CO')).toBe(true)
    expect(requested.filter((url) => /\/CO\./.test(url))).toHaveLength(1)
  })

  it('asks again for a failed file once told to, and clears the failure when it arrives', async () => {
    installFetch(/\/CO\./)
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await requestStates(['CO'])
    installFetch()
    await retryFailedData()
    const snapshot = housingStore.getSnapshot()
    expect(snapshot.failed.size).toBe(0)
    expect(snapshot.shards.has('CO')).toBe(true)
  })

  it('computes national tier counts and the state ranking from the tier file alone, equal to those from every state file', async () => {
    await requestTiers()
    expect(files().sort()).toEqual(['national', 'tiers'])
    const { tiers } = housingStore.getSnapshot()
    const inputs = { ...DEFAULT_AFFORDABILITY, annualIncome: 95_000 }

    const { records, meta } = readHousingData()
    const full = records
      .filter((r) => r.medianHomeValue !== null || r.medianRent !== null)
      .map((r) => ({
        ...r,
        propertyTaxRate: r.propertyTaxRate ?? meta.localCosts!.stateTaxRate[r.state ?? ''] ?? meta.localCosts!.nationalTaxRate,
        annualInsurance: meta.localCosts!.stateInsurance[r.state ?? ''] ?? meta.localCosts!.nationalInsurance,
      }))

    const fromTiers = classifyEntries(tiers!, inputs)
    const fromRecords = classifyEntries(full, inputs)
    expect(fromTiers.counts).toEqual(fromRecords.counts)
    expect(summarizeStates(groupByState(tiers!), fromTiers.tierByZip)).toEqual(summarizeStates(groupByState(full), fromRecords.tierByZip))
  })

  it('names tier entries from the search index and reuses the pairing', async () => {
    await Promise.all([requestTiers(), requestSearch()])
    const { tiers, search } = housingStore.getSnapshot()
    const named = joinNames(tiers!, search!)
    expect(named.find((e) => e.zip === '80202')?.name).toMatch(/Denver/)
    expect(joinNames(tiers!, search!)).toBe(named)
  })
})
