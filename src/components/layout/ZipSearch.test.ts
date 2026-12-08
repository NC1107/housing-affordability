import { describe, expect, it } from 'vitest'
import type { SearchEntry } from '../../types'
import { searchZips } from './ZipSearch'

const entry = (zip: string, name: string, state: string): SearchEntry => ({ zip, name: `${name}, ${state}`, state })

const ENTRIES: SearchEntry[] = [
  entry('12345', 'New Baltimore', 'NY'),
  entry('20169', 'New Baltimore', 'VA'),
  entry('21201', 'Baltimore', 'MD'),
  entry('21202', 'Baltimore', 'MD'),
  entry('21203', 'Baltimore', 'MD'),
  entry('06334', 'Baltic', 'CT'),
  entry('43004', 'Columbus', 'OH'),
  entry('43085', 'Columbus', 'OH'),
  entry('43201', 'Columbus', 'OH'),
  entry('17724', 'Columbus', 'PA'),
  entry('28722', 'Columbus', 'NC'),
]

describe('searchZips', () => {
  it('ranks an exact place name before names that merely contain it', () => {
    expect(searchZips(ENTRIES, 'Baltimore')[0].state).toBe('MD')
  })

  it('ranks prefix matches before substring matches', () => {
    expect(searchZips(ENTRIES, 'Balt').map((e) => e.name)).toEqual(['Baltimore, MD', 'Baltic, CT', 'New Baltimore, NY', 'New Baltimore, VA'])
  })

  it('puts the place with the most ZIPs first among equal matches', () => {
    expect(searchZips(ENTRIES, 'Columbus')[0].state).toBe('OH')
  })

  it('accepts a state code with or without a comma', () => {
    for (const query of ['Columbus OH', 'Columbus, OH', 'columbus,oh']) {
      expect(searchZips(ENTRIES, query).map((e) => e.state)).toEqual(['OH'])
    }
  })

  it('lists each place once', () => {
    expect(searchZips(ENTRIES, 'Columbus')).toHaveLength(3)
  })

  it('matches ZIP codes by prefix', () => {
    expect(searchZips(ENTRIES, '212').map((e) => e.zip)).toEqual(['21201', '21202', '21203'])
  })
})
