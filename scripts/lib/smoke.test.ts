import { describe, expect, it } from 'vitest'
import { checkCommuteDeployment, SMOKE_SHARDS } from './smoke'

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
const missing = { ok: false, status: 404, json: async () => ({}) }

describe('commute deployment smoke check', () => {
  it('passes when meta.json and every metro shard are served', async () => {
    const failures = await checkCommuteDeployment('https://example.test/', async (url) => (url.endsWith('meta.json') ? ok({ mode: 'drive' }) : ok({ '80202': { '80203': 5 } })))
    expect(failures).toEqual([])
  })

  it('reports a missing meta.json and missing shards by URL', async () => {
    const failures = await checkCommuteDeployment('https://example.test', async () => missing)
    expect(failures).toHaveLength(SMOKE_SHARDS.length + 1)
    expect(failures[0]).toContain('https://example.test/data/commute/meta.json answered 404')
  })

  it('reports an empty shard and a network error', async () => {
    const failures = await checkCommuteDeployment('https://example.test', async (url) => {
      if (url.endsWith('meta.json')) throw new Error('offline')
      return ok({})
    })
    expect(failures[0]).toContain('offline')
    expect(failures.some((f) => f.includes('has no work ZIPs'))).toBe(true)
  })
})
