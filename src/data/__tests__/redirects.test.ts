import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const rules = readFileSync(join(process.cwd(), 'public', '_redirects'), 'utf8')
  .split('\n')
  .filter((line) => line.trim() && !line.startsWith('#'))
  .map((line) => line.trim().split(/\s+/))

describe('public/_redirects', () => {
  it('sends trailing-slash URLs to the canonical slashless page', () => {
    expect(rules).toContainEqual(['/:page/', '/:page', '301'])
    expect(rules).toContainEqual(['/metro/:slug/', '/metro/:slug', '301'])
  })

  it('only matches slashed sources, so it cannot loop with the canonical URLs', () => {
    for (const [from] of rules) expect(from.endsWith('/')).toBe(true)
  })
})
