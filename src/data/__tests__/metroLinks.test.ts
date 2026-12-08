import { describe, expect, it } from 'vitest'
import { DEFAULT_AFFORDABILITY } from '../../services/defaults'
import { decodeShareState } from '../../utils/urlState'
import { toolHref } from '../metros'

describe('toolHref', () => {
  it('carries only the income and the state so the tool keeps its own defaults', () => {
    const href = toolHref({ state: 'OH' }, 90_000)
    expect(href.startsWith('/#')).toBe(true)
    expect([...new URLSearchParams(href.slice(2)).keys()].sort()).toEqual(['fst', 'inc', 'state', 'view'])
    const shared = decodeShareState(href.slice(2), DEFAULT_AFFORDABILITY)
    expect(shared.assumedDownPct).toBe(DEFAULT_AFFORDABILITY.assumedDownPct)
    expect(shared.monthlyDebts).toBe(0)
    expect(shared.filingStatus).toBeNull()
  })

  it('can open the map for a married couple filing jointly', () => {
    const shared = decodeShareState(toolHref({ state: 'OH' }, 120_000, 'married_joint').slice(2), DEFAULT_AFFORDABILITY)
    expect(shared.filingStatus).toBe('married_joint')
    expect(shared.income).toBe(120_000)
  })
})
