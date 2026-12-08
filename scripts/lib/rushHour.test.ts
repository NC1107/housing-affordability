import { describe, expect, it } from 'vitest'
import { urbanAreaOfZip } from '../../src/shared/rushHour'
import type { Metro } from './metros'
import { buildRushHourFile, matchUrbanArea, parseAreaName, parseUmrWorkbook, type UrbanArea } from './rushHour'

const area = (name: string, population: number, tti: number): UrbanArea => ({ name, ...parseAreaName(name), population, tti })

const metro = (name: string, zips: string[], cbsaCode = name): Metro => {
  const comma = name.lastIndexOf(',')
  return { cbsaCode, name, slug: name, principalCity: name.split(/[-,/]/)[0], states: name.slice(comma + 1).split('-').map((s) => s.trim()), zips }
}

describe('parseAreaName', () => {
  it('splits cities and states', () => {
    expect(parseAreaName('Washington DC-VA-MD')).toEqual({ cities: ['Washington'], states: ['DC', 'VA', 'MD'] })
    expect(parseAreaName('Los Angeles-Long Beach-Anaheim CA')).toEqual({ cities: ['Los Angeles', 'Long Beach', 'Anaheim'], states: ['CA'] })
  })

  it('keeps hyphenated city names whole', () => {
    expect(parseAreaName('Winston-Salem NC').cities[0]).toBe('Winston-Salem')
  })
})

describe('matchUrbanArea', () => {
  const areas = [
    area('Sarasota-Bradenton FL', 765, 1.18),
    area('North Port-Port Charlotte FL', 218, 1.08),
    area('Portland OR-WA', 2085, 1.4),
    area('Portland ME', 150, 1.08),
    area('Louisville-Jefferson County KY-IN', 1115, 1.2),
    area('Honolulu HI', 850, 1.51),
  ]

  it('prefers the largest area that shares a city, not the one named for the principal city', () => {
    expect(matchUrbanArea(metro('North Port-Bradenton-Sarasota, FL', []), areas)?.name).toBe('Sarasota-Bradenton FL')
  })

  it('requires one of the metro states, so same-named cities elsewhere do not match', () => {
    expect(matchUrbanArea(metro('Portland-Vancouver-Hillsboro, OR-WA', []), areas)?.name).toBe('Portland OR-WA')
    expect(matchUrbanArea(metro('Portland-South Portland, ME', []), areas)?.name).toBe('Portland ME')
  })

  it('reads slashes, a leading Urban and a trailing City as spelling, not as different places', () => {
    expect(matchUrbanArea(metro('Louisville/Jefferson County, KY-IN', []), areas)?.name).toContain('Louisville')
    expect(matchUrbanArea(metro('Urban Honolulu, HI', []), areas)?.name).toBe('Honolulu HI')
  })

  it('returns null when no urban area shares a city', () => {
    expect(matchUrbanArea(metro('Pikeville, KY', []), areas)).toBeNull()
  })
})

describe('parseUmrWorkbook', () => {
  const header = ['Area Group', 'Urban Area', 'Primary', 'Population', 'Year', 'Population', 'Travel Time Index']
  const areaRows = [
    header,
    ['101', 'Houston TX', 'TX', 'Vlg', 2023, 5700, 1.35],
    ['101', 'Houston TX', 'TX', 'Vlg', 2024, 5800, 1.36],
    ['393', 'Abilene TX', 'TX', 'Oth', 2024, 125, 1.1],
    ['393', 'Albany GA', 'GA', 'Oth', 2024, 97, 1.14],
  ]
  const summaryRows = [
    ['Area Group', 'Urban Area', 'Population', 'Year', 'Population', 'x', 'y', 'z', 'a', 'Travel Time Index'].map((c) => c),
    [null, '494 Area Average', null, 2023, 492, null, null, null, null, 1.24],
    [null, '494 Area Average', null, 2024, 492, null, null, null, null, 1.26],
  ]

  it('keeps the latest year, averages the other areas simply, and reads the national row of that year', () => {
    const table = parseUmrWorkbook(areaRows, summaryRows)
    expect(table.year).toBe(2024)
    expect(table.areas.map((a) => a.name)).toEqual(['Houston TX', 'Abilene TX', 'Albany GA'])
    expect(table.areas[0].tti).toBe(1.36)
    expect(table.remainingTti).toBe(1.12)
    expect(table.nationalTti).toBe(1.26)
  })
})

describe('buildRushHourFile', () => {
  const table = { year: 2024, nationalTti: 1.26, remainingTti: 1.12, areas: [area('Houston TX', 5800, 1.36)] }
  const metros = [
    metro('Houston-Pasadena-The Woodlands, TX', ['77001', '77002', '77494'], 'a'),
    metro('Smallville, TX', ['78001', '78002'], 'b'),
    metro('Tinytown, TX', ['78004'], 'c'),
  ]
  const file = buildRushHourFile({
    table,
    metros,
    allZips: ['77001', '77002', '77003', '77494', '78001', '78002', '78004', '79999'],
    metropolitan: new Set(['a', 'b']),
    edition: 'test',
  })

  it('gives a ZIP the index of its urban area', () => {
    expect(urbanAreaOfZip(file, '77494')).toEqual({ name: 'Houston TX', tti: 1.36 })
  })

  it('gives an unlisted metropolitan area the report average and a micropolitan one nothing', () => {
    expect(urbanAreaOfZip(file, '78001')?.tti).toBe(1.12)
    expect(urbanAreaOfZip(file, '78004')).toBeNull()
  })

  it('gives ZIPs outside every metro nothing, and ends a run at a ZIP that belongs to no metro', () => {
    expect(urbanAreaOfZip(file, '77003')).toBeNull()
    expect(file.runs[0]).toEqual([77001, 77002, 1])
  })
})
