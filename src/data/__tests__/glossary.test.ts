import { describe, it, expect } from 'vitest'
import { GLOSSARY, getGlossaryEntry } from '../glossary'

const REQUIRED = [
  'take-home',
  'comfortable-price',
  'lender-max',
  'dti-front',
  'dti-back',
  'pmi',
  'closing-costs',
  'stretch',
  'over-budget',
  'property-tax-effective-rate',
  'hpi',
  'acs',
  'margin-of-error',
  'drive-time-estimate',
  'price-to-income',
  'rent-vs-buy',
]

describe('glossary data', () => {
  it('has every required term', () => {
    for (const id of REQUIRED) expect(getGlossaryEntry(id), id).toBeDefined()
  })

  it('has unique, url-safe ids', () => {
    const ids = GLOSSARY.map((entry) => entry.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/)
  })

  it('only relates to entries that exist and never to itself', () => {
    for (const entry of GLOSSARY) {
      for (const rel of entry.related) {
        expect(getGlossaryEntry(rel), `${entry.id} -> ${rel}`).toBeDefined()
        expect(rel).not.toBe(entry.id)
      }
    }
  })

  it('keeps popover text short and the full definition longer', () => {
    for (const entry of GLOSSARY) {
      expect(entry.short.length, entry.id).toBeLessThanOrEqual(160)
      expect(entry.definition.length, entry.id).toBeGreaterThan(entry.short.length)
    }
  })

  it('contains no em dash', () => {
    expect(JSON.stringify(GLOSSARY)).not.toContain('\u2014')
  })
})
