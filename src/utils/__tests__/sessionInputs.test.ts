import { describe, expect, it } from 'vitest'
import { DEFAULT_AFFORDABILITY } from '../../services/defaults'
import { toolHref } from '../../data/metros'
import { decodeShareState, encodeShareState, type ShareState } from '../urlState'
import { mergeToolHref, readSessionInputs, saveSessionInputs, SESSION_INPUTS_KEY } from '../sessionInputs'

const visitor: ShareState = {
  ...decodeShareState('', DEFAULT_AFFORDABILITY),
  income: 78_000,
  filingState: 'OH',
  cash: 25_000,
  monthlyDebts: 350,
  currentRent: 1_400,
  workZip: '43215',
  commuteMinutes: 30,
  rushHour: false,
  view: 'state',
  state: 'OH',
  zip: null,
}

describe('following a metro guide link with stored inputs', () => {
  const stored = encodeShareState(visitor)

  it('keeps cash, debts, rent, work ZIP and commute length that the guide does not talk about', () => {
    const href = mergeToolHref(toolHref({ state: 'TX' }, 100_000), stored)
    const shared = decodeShareState(href.slice(2), DEFAULT_AFFORDABILITY)
    expect(shared.cash).toBe(25_000)
    expect(shared.monthlyDebts).toBe(350)
    expect(shared.currentRent).toBe(1_400)
    expect(shared.workZip).toBe('43215')
    expect(shared.commuteMinutes).toBe(30)
  })

  it('sets what the guide is about: the income band, filing status and the state to look at', () => {
    const shared = decodeShareState(mergeToolHref(toolHref({ state: 'TX' }, 100_000, 'married_joint'), stored).slice(2), DEFAULT_AFFORDABILITY)
    expect(shared.income).toBe(100_000)
    expect(shared.filingStatus).toBe('married_joint')
    expect(shared.view).toBe('state')
    expect(shared.state).toBe('TX')
  })

  it('does not move the visitor residence tax state to the metro they are reading about', () => {
    const shared = decodeShareState(mergeToolHref(toolHref({ state: 'TX' }, 100_000), stored).slice(2), DEFAULT_AFFORDABILITY)
    expect(shared.filingState).toBe('OH')
  })

  it('uses the guide state for tax only when the visitor had none', () => {
    const noState = encodeShareState({ ...visitor, filingState: null })
    expect(decodeShareState(mergeToolHref(toolHref({ state: 'TX' }, 100_000), noState).slice(2), DEFAULT_AFFORDABILITY).filingState).toBe('TX')
  })

  it('leaves the link alone without stored inputs and ignores other hrefs', () => {
    const plain = toolHref({ state: 'TX' }, 100_000)
    expect(mergeToolHref(plain, null)).toBe(plain)
    expect(mergeToolHref('/methodology', stored)).toBe('/methodology')
  })

  it('drops the zip the visitor last had open, since the link opens the state', () => {
    const withZip = encodeShareState({ ...visitor, view: 'zip', zip: '43207' })
    expect(mergeToolHref(toolHref({ state: 'TX' }, 100_000), withZip)).not.toContain('zip=')
  })
})

describe('session storage', () => {
  it('round-trips and survives storage that throws', () => {
    const data = new Map<string, string>()
    const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => void data.set(key, value) }
    saveSessionInputs(storage, 'inc=1000')
    expect(data.get(SESSION_INPUTS_KEY)).toBe('inc=1000')
    expect(readSessionInputs(storage)).toBe('inc=1000')
    const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
    expect(() => saveSessionInputs(broken, 'x')).not.toThrow()
    expect(readSessionInputs(broken)).toBeNull()
    expect(readSessionInputs(null)).toBeNull()
  })
})
