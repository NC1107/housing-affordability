import { describe, expect, it } from 'vitest'
import { appreciationLabel, hpiNote, showsAppreciation } from '../hpiNote'

describe('HPI level notes', () => {
  it('shows the 5-year change only when the price trend is local', () => {
    expect(showsAppreciation('zip5')).toBe(true)
    expect(showsAppreciation('zip3')).toBe(true)
    expect(showsAppreciation('county')).toBe(true)
    expect(showsAppreciation('cbsa')).toBe(false)
    expect(showsAppreciation('state')).toBe(false)
    expect(showsAppreciation(undefined)).toBe(false)
  })

  it('labels a county trend as such', () => {
    expect(appreciationLabel('county')).toContain('county trend')
    expect(appreciationLabel('zip5')).not.toContain('county')
  })

  it('explains metro, statewide and unadjusted values', () => {
    expect(hpiNote('cbsa')).toBe('Home value estimated from a metro-wide price trend; local prices may differ.')
    expect(hpiNote('state')).toContain('statewide price trend')
    expect(hpiNote(undefined)).toContain('not adjusted')
  })

  it('adds no note for local levels', () => {
    expect(hpiNote('zip5')).toBeNull()
    expect(hpiNote('zip3')).toBeNull()
    expect(hpiNote('county')).toBeNull()
  })
})
