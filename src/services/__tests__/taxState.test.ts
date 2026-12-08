import { describe, expect, it } from 'vitest'
import { estimateTakeHome } from '../tax'
import { describeTaxStateSource, resolveTaxState } from '../taxState'

const none = { chosen: null, currentZipState: null, viewedState: null, workZipState: null }

describe('resolveTaxState', () => {
  it('keeps state income tax for a commuter who left State on Auto and set only a work ZIP', () => {
    const choice = resolveTaxState({ ...none, workZipState: 'MD' })
    expect(choice).toEqual({ state: 'MD', source: 'work-zip' })
    const withState = estimateTakeHome({ grossIncome: 165_000, filingStatus: 'head_of_household', state: choice!.state })
    const federalOnly = estimateTakeHome({ grossIncome: 165_000, filingStatus: 'head_of_household', state: 'TX' })
    expect(federalOnly.takeHomeMonthly - withState.takeHomeMonthly).toBeGreaterThan(500)
  })

  it('prefers the form choice, then where the user lives, then the state being viewed, then the work ZIP', () => {
    const all = { chosen: 'OH', currentZipState: 'MD', viewedState: 'DC', workZipState: 'VA' } as const
    expect(resolveTaxState(all)?.source).toBe('chosen')
    expect(resolveTaxState({ ...all, chosen: null })?.source).toBe('current-zip')
    expect(resolveTaxState({ ...all, chosen: null, currentZipState: null })?.source).toBe('viewing')
    expect(resolveTaxState({ ...all, chosen: null, currentZipState: null, viewedState: null })?.source).toBe('work-zip')
  })

  it('returns nothing when no state is known, so the app says state tax is not included', () => {
    expect(resolveTaxState(none)).toBeNull()
  })

  it('explains the source in words', () => {
    expect(describeTaxStateSource({ state: 'MD', source: 'work-zip' })).toBe('MD from your work ZIP')
  })
})
