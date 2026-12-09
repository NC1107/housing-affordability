import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EXAMPLE_QUERIES } from '../examples'
import { PARAM_NAMES, parseAffordParams } from '../params'

const text = readFileSync(join(process.cwd(), 'public', 'llms.txt'), 'utf8')

describe('llms.txt', () => {
  it('documents exactly the parameters the function accepts', () => {
    const section = text.slice(text.indexOf('Parameters:'), text.indexOf('Each answer holds'))
    const documented = [...section.matchAll(/^- (\w+)(?: \(required\))?: /gm)].map((match) => match[1])
    expect(documented.sort()).toEqual([...PARAM_NAMES].sort())
  })

  it('marks only income as required', () => {
    expect([...text.matchAll(/^- (\w+) \(required\)/gm)].map((match) => match[1])).toEqual(['income'])
  })

  it('uses only accepted parameters, with values the function accepts, in every URL', () => {
    const urls = text.match(/https:\/\/affordzip\.com\/afford(?:\.json)?\?[^\s)]+/g) ?? []
    expect(urls.length).toBeGreaterThanOrEqual(4)
    for (const url of urls) {
      const query = new URL(url).searchParams
      for (const name of query.keys()) expect(PARAM_NAMES, `${name} in ${url}`).toContain(name)
      expect(parseAffordParams(query).ok, url).toBe(true)
    }
  })

  it('lists the sitemap examples', () => {
    for (const query of EXAMPLE_QUERIES) expect(text).toContain(`https://affordzip.com/afford?${query}`)
  })
})
