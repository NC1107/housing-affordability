import { describe, it, expect } from 'vitest'
import { buildCountyByZip } from './housing-data'
import { buildMetros, parseCbsaTitle, parseCbsaTitles, slugify } from './metros'

describe('slugify', () => {
  it('lowercases, strips accents and collapses punctuation', () => {
    expect(slugify('San José, CA')).toBe('san-jose-ca')
    expect(slugify('St. Louis MO')).toBe('st-louis-mo')
    expect(slugify('  Winston-Salem  NC ')).toBe('winston-salem-nc')
  })
})

describe('parseCbsaTitle', () => {
  it('takes the first city and the full state list', () => {
    expect(parseCbsaTitle('Denver-Aurora-Centennial, CO')).toEqual({ principalCity: 'Denver', states: ['CO'] })
    expect(parseCbsaTitle('Washington-Arlington-Alexandria, DC-VA-MD-WV')).toEqual({
      principalCity: 'Washington',
      states: ['DC', 'VA', 'MD', 'WV'],
    })
  })

  it('keeps hyphenated city names whole', () => {
    expect(parseCbsaTitle('Winston-Salem, NC').principalCity).toBe('Winston-Salem')
    expect(parseCbsaTitle('Scranton--Wilkes-Barre, PA').principalCity).toBe('Scranton')
    expect(parseCbsaTitle('Wilkes-Barre--Hazleton, PA').principalCity).toBe('Wilkes-Barre')
  })
})

describe('parseCbsaTitles', () => {
  it('reads titles and types and skips rows of other kinds', () => {
    const rows = [
      ['Title row'],
      ['CBSA Code', 'CBSA Title', 'Metropolitan/Micropolitan Statistical Area'],
      ['19740', 'Denver-Aurora-Centennial, CO', 'Metropolitan Statistical Area'],
      ['10100', 'Aberdeen, SD', 'Micropolitan Statistical Area'],
      ['99999', 'Footnote', ''],
    ]
    const titles = parseCbsaTitles(rows)
    expect([...titles.keys()]).toEqual(['19740', '10100'])
    expect(titles.get('10100')?.type).toBe('Micropolitan Statistical Area')
  })
})

describe('buildCountyByZip', () => {
  it('picks the county covering most of the ZIP', () => {
    const text = [
      'GEOID_ZCTA5_20|GEOID_COUNTY_20|NAMELSAD_COUNTY_20|AREALAND_PART',
      '80202|08031|Denver County|900',
      '80202|08005|Arapahoe County|100',
    ].join('\n')
    expect(buildCountyByZip(text).get('80202')).toBe('08031')
  })
})

describe('buildMetros', () => {
  const titles = new Map([
    ['19740', { title: 'Denver-Aurora-Centennial, CO', type: 'Metropolitan Statistical Area' as const }],
    ['38900', { title: 'Portland-Vancouver-Hillsboro, OR-WA', type: 'Metropolitan Statistical Area' as const }],
    ['38901', { title: 'Portland-South Portland, ME', type: 'Metropolitan Statistical Area' as const }],
    ['39000', { title: 'Portland, OR', type: 'Metropolitan Statistical Area' as const }],
  ])
  const cbsaByCounty = new Map([
    ['08031', '19740'],
    ['08005', '19740'],
    ['41051', '38900'],
    ['23005', '38901'],
    ['41999', '39000'],
  ])
  const countyByZip = new Map([
    ['80202', '08031'],
    ['80010', '08005'],
    ['97201', '41051'],
    ['04101', '23005'],
    ['97999', '41999'],
    ['59999', '30001'],
  ])

  it('groups sorted ZIPs by CBSA through the dominant county', () => {
    const metros = buildMetros({ titles, cbsaByCounty, countyByZip, zips: ['80202', '80010', '59999', '11111'] })
    expect(metros).toEqual([
      {
        cbsaCode: '19740',
        name: 'Denver-Aurora-Centennial, CO',
        slug: 'denver-co',
        principalCity: 'Denver',
        states: ['CO'],
        zips: ['80010', '80202'],
      },
    ])
  })

  it('omits CBSAs without ZIPs and disambiguates colliding slugs with the CBSA code', () => {
    const metros = buildMetros({ titles, cbsaByCounty, countyByZip, zips: ['97201', '04101', '97999'] })
    expect(metros.map((m) => [m.cbsaCode, m.slug])).toEqual([
      ['38900', 'portland-or'],
      ['38901', 'portland-me'],
      ['39000', 'portland-or-39000'],
    ])
  })
})
