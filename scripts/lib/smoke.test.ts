import { describe, expect, it } from 'vitest'
import { checkCommuteDeployment, SMOKE_SHARDS, validateCommuteMeta } from './smoke'

const NOW = new Date('2026-12-08T00:00:00Z')
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
const missing = { ok: false, status: 404, json: async () => ({}) }

const realMeta = { mode: 'drive', maxMinutes: 85, source: 'OpenStreetMap contributors (ODbL), Valhalla', generatedAt: '2026-12-01T00:00:00.000Z' }
const shards: Record<string, unknown> = {
  '770': { '77002': { '77002': 0, '77494': 36 } },
  '900': { '90012': { '90012': 0, '90210': 27 } },
  '606': { '60601': { '60601': 0, '60540': 38 } },
}
const serve = (meta: unknown, overrides: Record<string, unknown> = {}) => async (url: string) => {
  if (url.endsWith('meta.json')) return ok(meta)
  const prefix = url.split('/').pop()!.replace('.json', '')
  return ok(overrides[prefix] ?? shards[prefix] ?? { [`${prefix}01`]: { [`${prefix}01`]: 0 } })
}

describe('commute deployment smoke check', () => {
  it('passes when real meta.json, every metro shard and the reference pairs are served', async () => {
    expect(await checkCommuteDeployment('https://example.test/', serve(realMeta), NOW)).toEqual([])
  })

  it('reports a missing meta.json and missing shards by URL', async () => {
    const failures = await checkCommuteDeployment('https://example.test', async () => missing, NOW)
    expect(failures).toHaveLength(SMOKE_SHARDS.length + 1)
    expect(failures[0]).toContain('https://example.test/data/commute/meta.json answered 404')
  })

  it('reports an empty shard and a network error', async () => {
    const failures = await checkCommuteDeployment('https://example.test', async (url) => {
      if (url.endsWith('meta.json')) throw new Error('offline')
      return ok({})
    }, NOW)
    expect(failures[0]).toContain('offline')
    expect(failures.some((f) => f.includes('has no work ZIPs'))).toBe(true)
  })

  it('rejects the test fixture meta.json that the e2e suite serves', async () => {
    const fixture = { mode: 'drive', maxMinutes: 85, source: 'Test fixture, not real routing data', generatedAt: '2026-12-07T00:00:00.000Z' }
    const failures = await checkCommuteDeployment('https://example.test', serve(fixture), NOW)
    expect(failures.some((f) => f.includes('test fixture'))).toBe(true)
  })

  it('rejects a reference pair that is missing or far from the known drive time', async () => {
    const missingPair = await checkCommuteDeployment('https://example.test', serve(realMeta, { '770': { '77002': { '77002': 0 } } }), NOW)
    expect(missingPair.some((f) => f.includes('77002 to 77494 is missing'))).toBe(true)
    const wrong = await checkCommuteDeployment('https://example.test', serve(realMeta, { '770': { '77002': { '77494': 12 } } }), NOW)
    expect(wrong.some((f) => f.includes('77002 to 77494 is 12 minutes'))).toBe(true)
  })
})

describe('validateCommuteMeta', () => {
  it('accepts recent real metadata and rejects undated, stale or future data', () => {
    expect(validateCommuteMeta(realMeta, NOW)).toEqual([])
    expect(validateCommuteMeta({ source: 'x' }, NOW)[0]).toContain('generatedAt')
    expect(validateCommuteMeta({ ...realMeta, generatedAt: '2024-01-01T00:00:00Z' }, NOW)[0]).toContain('days old')
    expect(validateCommuteMeta({ ...realMeta, generatedAt: '2027-06-01T00:00:00Z' }, NOW)[0]).toContain('future')
    expect(validateCommuteMeta(null, NOW)).toHaveLength(1)
    expect(validateCommuteMeta({ ...realMeta, maxMinutes: 60 }, NOW)[0]).toContain('maxMinutes is 60')
    expect(validateCommuteMeta({ source: 'x', generatedAt: realMeta.generatedAt }, NOW)[0]).toContain('maxMinutes is undefined')
  })
})
