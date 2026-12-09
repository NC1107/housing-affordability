import { describe, expect, it } from 'vitest'
import { AFFORD_PARAMS, PARAM_NAMES, canonicalQuery, parseAffordParams } from '../params'
import { EXAMPLE_QUERIES } from '../examples'

const parse = (query: string) => parseAffordParams(new URLSearchParams(query))

function ok(query: string) {
  const result = parse(query)
  if (!result.ok) throw new Error(result.errors.join(' '))
  return result
}

describe('parseAffordParams', () => {
  it('reads every parameter and fills the app defaults', () => {
    const { params } = ok('income=95000&state=md&filing=married&mode=buy&cash=40000&rate=7&debts=400&rent=1800&zip=21201&metro=Baltimore-MD')
    expect(params).toEqual({ income: 95000, state: 'MD', filing: 'married', mode: 'buy', cash: 40000, rate: 7, debts: 400, rent: 1800, zip: '21201', metro: 'baltimore-md' })
    expect(ok('income=95000').params).toMatchObject({ state: null, filing: 'single', mode: 'buy', cash: null, rate: 6.5, debts: 0, rent: null, zip: null, metro: null })
  })

  it('accepts money the way the app fields do', () => {
    expect(ok('income=$95k').params.income).toBe(95000)
    expect(ok('income=95,000').params.income).toBe(95000)
    expect(ok('income=1.2m').params.income).toBe(1_200_000)
  })

  it('clamps and rounds like the share-link decoder and says so', () => {
    const { params, notes } = ok('income=95400&cash=40400&rate=45&debts=61000&rent=1830')
    expect(params).toMatchObject({ income: 95000, cash: 40000, rate: 20, debts: 50000, rent: 1850 })
    expect(notes.join(' ')).toContain('income 95,400 was adjusted to 95,000')
    expect(ok('income=9000000').params.income).toBe(2_000_000)
    expect(ok('income=95000&rate=0.01').params.rate).toBe(0.1)
  })

  it('ignores unknown parameters and drops cash when renting', () => {
    const { params, notes } = ok('income=95000&mode=rent&cash=40000&utm_source=x&foo=bar')
    expect(params.cash).toBeNull()
    expect(notes).toContain('cash is ignored when mode is rent.')
    expect(canonicalQuery(params)).toBe('income=95000&filing=single&mode=rent')
  })

  it.each([
    ['', 'income is required'],
    ['income=abc', 'income must be a dollar amount'],
    ['income=0', 'income must be more than 0'],
    ['income=99999999999', 'income is too large'],
    ['income=95000&state=PR', 'state must be'],
    ['income=95000&state=ZZ', 'state must be'],
    ['income=95000&filing=couple', 'filing must be'],
    ['income=95000&mode=lease', 'mode must be'],
    ['income=95000&rate=high', 'rate must be a number'],
    ['income=95000&debts=-5', 'debts must be a dollar amount'],
    ['income=95000&zip=2120', 'zip must be a five-digit'],
    ['income=95000&metro=../etc', 'metro must be the slug'],
  ])('rejects %j', (query, message) => {
    const result = parse(query)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors.join(' ')).toContain(message)
  })

  it('reports every problem at once', () => {
    const result = parse('income=abc&state=ZZ')
    expect(!result.ok && result.errors).toHaveLength(2)
  })
})

describe('canonicalQuery', () => {
  it('gives equal inputs one spelling', () => {
    const a = ok('state=MD&income=95,000&mode=buy&cash=40000').params
    const b = ok('cash=$40k&income=95000&filing=single&state=md&extra=1').params
    expect(canonicalQuery(a)).toBe(canonicalQuery(b))
  })

  it.each(EXAMPLE_QUERIES)('lists example %s in canonical form', (query) => {
    expect(canonicalQuery(ok(query).params)).toBe(query)
  })
})

describe('parameter list', () => {
  it('is unique and requires only income', () => {
    expect(new Set(PARAM_NAMES).size).toBe(AFFORD_PARAMS.length)
    expect(AFFORD_PARAMS.filter((spec) => spec.required).map((spec) => spec.name)).toEqual(['income'])
  })

  it('has an example for each parameter that parses', () => {
    const query = AFFORD_PARAMS.map((spec) => `${spec.name}=${spec.example}`).join('&')
    expect(ok(query).params.metro).toBe('denver-co')
  })
})
