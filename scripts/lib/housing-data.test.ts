import { describe, it, expect } from 'vitest'
import { acsWindow } from '../../src/shared/dataContract'
import {
  adjustHomeValue,
  appreciation5yr,
  buildHousingRecords,
  buildHpiSeries,
  buildPlacements,
  selectHpi,
  cleanPlaceName,
  mergeAcsFields,
  parseAcsApiResponse,
  parseAcsBulkTable,
  parseAcsNumber,
  normalizeZip,
  parseCbsaCrosswalk,
} from './housing-data'

describe('parseAcsNumber', () => {
  it('treats Census sentinel negatives and blanks as null', () => {
    expect(parseAcsNumber('-666666666')).toBeNull()
    expect(parseAcsNumber(-222222222)).toBeNull()
    expect(parseAcsNumber('')).toBeNull()
    expect(parseAcsNumber(null)).toBeNull()
    expect(parseAcsNumber('abc')).toBeNull()
  })

  it('parses real estimates', () => {
    expect(parseAcsNumber('561100')).toBe(561100)
    expect(parseAcsNumber(0)).toBe(0)
  })
})

describe('acsWindow', () => {
  it('uses the middle year of the five-year window', () => {
    expect(acsWindow(2024)).toEqual({ start: 2020, end: 2024, midpoint: 2022 })
  })
})

describe('parseAcsBulkTable', () => {
  const table = [
    'GEO_ID|B25077_E001|B25077_M001',
    '0100000US|332700|236',
    '860Z200US00601|-666666666|-222222222',
    '860Z200US10001|561100|361292',
    '860Z200US7830|120000|5',
  ].join('\n')

  it('keeps only ZCTA rows and nulls sentinels', () => {
    const parsed = parseAcsBulkTable(table)
    expect([...parsed.keys()]).toEqual(['00601', '10001', '07830'])
    expect(parsed.get('00601')).toBeNull()
    expect(parsed.get('10001')).toBe(561100)
  })
})

describe('parseAcsApiResponse', () => {
  it('maps variables to fields and handles sentinels', () => {
    const rows = [
      ['B25077_001E', 'B25064_001E', 'B19013_001E', 'zip code tabulation area'],
      ['561100', '3361', '129852', '10001'],
      ['-666666666', null, '-666666666', '00601'],
    ]
    const merged = mergeAcsFields(parseAcsApiResponse(rows))
    expect(merged.get('10001')).toEqual({ medianHomeValue: 561100, medianRent: 3361, medianHouseholdIncome: 129852 })
    expect(merged.get('00601')).toEqual({ medianHomeValue: null, medianRent: null, medianHouseholdIncome: null })
  })

  it('rejects malformed responses', () => {
    expect(() => parseAcsApiResponse({ error: 'x' })).toThrow()
    expect(() => parseAcsApiResponse([['B25077_001E'], ['1']])).toThrow()
  })
})

describe('HPI adjustment', () => {
  const hpi = { 2020: 200, 2022: 250, 2025: 300 }

  it('scales the ACS value by latest HPI over midpoint HPI', () => {
    expect(adjustHomeValue(500000, hpi, 2022, 2025)).toBeCloseTo(600000)
  })

  it('returns null when an index year is missing', () => {
    expect(adjustHomeValue(500000, { 2025: 300 }, 2022, 2025)).toBeNull()
    expect(adjustHomeValue(500000, undefined, 2022, 2025)).toBeNull()
  })

  it('computes five-year appreciation to one decimal', () => {
    expect(appreciation5yr(hpi, 2025)).toBe(50)
    expect(appreciation5yr({ 2020: 3, 2025: 4 }, 2025)).toBe(33.3)
    expect(appreciation5yr({ 2025: 4 }, 2025)).toBeNull()
  })
})

describe('buildHpiSeries', () => {
  it('skips gaps and reports the latest year', () => {
    const rows = [
      ['01001', 2024, '', 300],
      ['01001', 2025, '', '.'],
      ['1002', 2025, '', 150],
    ]
    const { series, latestYear } = buildHpiSeries(rows, { key: 0, year: 1, hpi: 3 })
    expect(latestYear).toBe(2025)
    expect(series.get('01001')).toEqual({ 2024: 300 })
    expect(series.get('01002')).toEqual({ 2025: 150 })
  })
})

describe('buildPlacements', () => {
  const zctaCols = 'OID_ZCTA5_20|GEOID_ZCTA5_20|NAMELSAD_ZCTA5_20|AREALAND_ZCTA5_20|AREAWATER_ZCTA5_20|MTFCC_ZCTA5_20|CLASSFP_ZCTA5_20|FUNCSTAT_ZCTA5_20'
  const county = [
    `﻿${zctaCols}|OID_COUNTY_20|GEOID_COUNTY_20|NAMELSAD_COUNTY_20|AREALAND_COUNTY_20|AREAWATER_COUNTY_20|MTFCC_COUNTY_20|CLASSFP_COUNTY_20|FUNCSTAT_COUNTY_20|AREALAND_PART|AREAWATER_PART`,
    '||||||||1|01003|Baldwin County|1|1|G|H1|A|10|0',
    '1|10001|ZCTA5 10001|1|1|G|B5|S|2|36061|New York County|1|1|G|H1|A|500|0',
    '1|10001|ZCTA5 10001|1|1|G|B5|S|3|34017|Hudson County|1|1|G|H1|A|50|0',
  ].join('\n')
  const place = [
    `${zctaCols}|OID_PLACE_20|GEOID_PLACE_20|NAMELSAD_PLACE_20|AREALAND_PLACE_20|AREAWATER_PLACE_20|MTFCC_PLACE_20|CLASSFP_PLACE_20|FUNCSTAT_PLACE_20|AREALAND_PART|AREAWATER_PART`,
    '1|10001|ZCTA5 10001|1|1|G|B5|S|4|3651000|New York city|1|1|G|C1|A|400|0',
    '1|10001|ZCTA5 10001|1|1|G|B5|S|5|3422000|Hoboken city|1|1|G|C1|A|20|0',
  ].join('\n')

  it('picks the state and place covering the most land', () => {
    expect(buildPlacements(county, place).get('10001')).toEqual({ state: 'NY', countyFips: '36061', name: 'New York, NY' })
  })

  it('strips legal suffixes from place names', () => {
    expect(cleanPlaceName('Austin city')).toBe('Austin')
    expect(cleanPlaceName('Hamden town')).toBe('Hamden')
    expect(cleanPlaceName('Beverly Hills CDP')).toBe('Beverly Hills')
  })
})

describe('selectHpi', () => {
  const index = {
    zip5: new Map([['10001', { 2020: 1, 2025: 2 }]]),
    zip3: new Map([['100', { 2020: 1, 2022: 1, 2025: 2 }]]),
    county: new Map([['36061', { 2020: 1, 2022: 1, 2025: 3 }]]),
    cbsa: new Map([['35620', { 2020: 1, 2022: 1, 2025: 5 }]]),
    state: new Map([['NY', { 2020: 1, 2022: 1, 2025: 4 }]]),
  }
  const years = [2022, 2020, 2025]

  it('skips levels that lack a required year and falls through the chain', () => {
    const keys = { zip5: '10001', zip3: '100', county: '36061', cbsa: '35620', state: 'NY' }
    expect(selectHpi(index, keys, years)?.level).toBe('zip3')
    expect(selectHpi(index, { ...keys, zip3: '999' }, years)?.level).toBe('county')
    expect(selectHpi(index, { ...keys, zip3: '999', county: '99999' }, years)?.level).toBe('cbsa')
    expect(selectHpi(index, { ...keys, zip3: '999', county: undefined, cbsa: undefined }, years)?.level).toBe('state')
    expect(selectHpi(index, { zip5: '1', zip3: '2', county: undefined, cbsa: undefined, state: 'ZZ' }, years)).toBeNull()
  })
})

describe('buildHousingRecords', () => {
  const acs = new Map([
    ['10001', { medianHomeValue: 500000, medianRent: 3000, medianHouseholdIncome: 100000 }],
    ['10002', { medianHomeValue: 400000, medianRent: null, medianHouseholdIncome: null }],
    ['20002', { medianHomeValue: 300000, medianRent: null, medianHouseholdIncome: null }],
    ['30003', { medianHomeValue: null, medianRent: null, medianHouseholdIncome: null }],
  ])
  const hpi = {
    zip5: new Map([['10001', { 2020: 100, 2022: 125, 2025: 150 }]]),
    zip3: new Map([['100', { 2020: 100, 2022: 100, 2025: 110 }]]),
    county: new Map(),
    cbsa: new Map([['35620', { 2020: 100, 2022: 100, 2025: 120 }]]),
    state: new Map(),
  }
  const placements = new Map([
    ['10001', { state: 'NY', countyFips: '36061', name: 'New York, NY' }],
    ['10002', { state: 'NY', countyFips: '36061' }],
    ['20002', { state: 'NY', countyFips: '36047' }],
    ['30003', { state: 'NJ', countyFips: '34013' }],
  ])
  const cbsaByCounty = new Map([['36047', '35620']])
  const centroids = new Map(
    ['10001', '10002', '20002', '30003', '40004'].map((zip, i) => [zip, { lat: 40 + i, lon: -74 - i }]),
  )
  const build = (overrides: object = {}) =>
    buildHousingRecords({ acs, hpi, placements, centroids, cbsaByCounty, acsVintage: 2024, hpiYear: 2025, ...overrides })
  const byZip = (records: ReturnType<typeof build>) => Object.fromEntries(records.map((r) => [r.zip, r]))

  it('uses the finest HPI level available and leaves the rest unadjusted', () => {
    const records = byZip(build())
    expect(records['10001']).toEqual({
      zip: '10001',
      lat: 40,
      lon: -74,
      state: 'NY',
      name: 'New York, NY',
      medianHomeValue: 600000,
      medianRent: 3000,
      medianHouseholdIncome: 100000,
      appreciation5yr: 50,
      hpiLevel: 'zip5',
    })
    expect(records['10002'].medianHomeValue).toBe(440000)
    expect(records['10002'].appreciation5yr).toBe(10)
    expect(records['10002'].hpiLevel).toBe('zip3')
    expect(records['20002'].medianHomeValue).toBe(360000)
    expect(records['20002'].appreciation5yr).toBe(20)
    expect(records['20002'].hpiLevel).toBe('cbsa')
  })

  it('keeps centroid-only and valueless ZIPs as empty records so they stay valid work locations', () => {
    const records = byZip(build())
    expect(records['30003']).toEqual({ zip: '30003', lat: 43, lon: -77, state: 'NJ', medianHomeValue: null, medianRent: null })
    expect(records['40004']).toEqual({ zip: '40004', lat: 44, lon: -78, medianHomeValue: null, medianRent: null })
  })

  it('drops ACS ZIPs that have no centroid and emits ZIPs in order', () => {
    const records = build({ centroids: new Map([['20002', { lat: 1, lon: 2 }], ['10001', { lat: 3, lon: 4 }]]) })
    expect(records.map((r) => r.zip)).toEqual(['10001', '20002'])
  })

  it('leaves values unadjusted when no level covers the ZIP', () => {
    const acsOnly = new Map([['99999', { medianHomeValue: 100000, medianRent: null, medianHouseholdIncome: null }]])
    const records = build({ acs: acsOnly, centroids: new Map([['99999', { lat: 1, lon: 2 }]]) })
    expect(records[0].medianHomeValue).toBe(100000)
    expect(records[0].hpiLevel).toBeUndefined()
  })
})

describe('HPI level chain order', () => {
  const full = { 2020: 1, 2022: 1, 2025: 2 }
  const levels = ['zip5', 'zip3', 'county', 'cbsa', 'state'] as const
  const keys = { zip5: 'a', zip3: 'b', county: 'c', cbsa: 'd', state: 'e' }

  it.each(levels.map((level, i) => [level, levels.slice(0, i)] as const))(
    'selects %s when every finer level is missing',
    (level, missing) => {
      const index = Object.fromEntries(
        levels.map((l) => [l, new Map((missing as readonly string[]).includes(l) ? [] : [[keys[l], full]])]),
      ) as never
      expect(selectHpi(index, keys, [2020, 2022, 2025])?.level).toBe(level)
    },
  )

  it('rejects a level that is missing the midpoint or the latest year', () => {
    const index = {
      zip5: new Map([['a', { 2020: 1, 2025: 2 }]]),
      zip3: new Map([['b', { 2020: 1, 2022: 1 }]]),
      county: new Map(),
      cbsa: new Map(),
      state: new Map(),
    }
    expect(selectHpi(index, keys, [2020, 2022, 2025])).toBeNull()
  })
})

describe('HPI edge cases', () => {
  it('skips zero and negative index values', () => {
    const rows = [['01001', 2024, 0], ['01001', 2025, -5], ['01002', 2025, 120]]
    const { series, latestYear } = buildHpiSeries(rows, { key: 0, year: 1, hpi: 2 })
    expect(series.has('01001')).toBe(false)
    expect(series.get('01002')).toEqual({ 2025: 120 })
    expect(latestYear).toBe(2025)
  })

  it('does not count a year whose only value is invalid as the latest year', () => {
    const { latestYear } = buildHpiSeries([['01001', 2026, 0], ['01001', 2025, 100]], { key: 0, year: 1, hpi: 2 })
    expect(latestYear).toBe(2025)
  })

  it('returns null appreciation when the base year or the series is missing', () => {
    expect(appreciation5yr(undefined, 2025)).toBeNull()
    expect(appreciation5yr({ 2020: 100 }, 2025)).toBeNull()
  })
})

describe('ACS parsing edge cases', () => {
  it('keeps leading zeros on ZCTA keys', () => {
    const text = ['GEO_ID|B25077_E001|B25077_M001', '860Z200US00501|250000|1000', '860Z200US501|1|1'].join('\n')
    expect([...parseAcsBulkTable(text).keys()]).toEqual(['00501'])
    expect(normalizeZip('501')).toBe('00501')
    expect(normalizeZip('123456')).toBeNull()
    expect(normalizeZip('12a45')).toBeNull()
  })

  it('skips malformed rows without throwing', () => {
    const text = [
      'GEO_ID|B25077_E001',
      '',
      'garbage',
      '860Z200US12345',
      '860Z200US12346|abc|1',
      '860Z200US12347|-666666666|1',
      '860Z200US12348|99000|1',
    ].join('\n')
    const parsed = parseAcsBulkTable(text)
    expect(parsed.get('12345')).toBeNull()
    expect(parsed.get('12346')).toBeNull()
    expect(parsed.get('12347')).toBeNull()
    expect(parsed.get('12348')).toBe(99000)
    expect(parsed.size).toBe(4)
  })

  it('normalizes API ZCTA codes and skips non-ZIP rows', () => {
    const rows = [
      ['B25077_001E', 'B25064_001E', 'B19013_001E', 'zip code tabulation area'],
      ['100', '900', '50000', '501'],
      ['100', '900', '50000', 'XXXXX'],
    ]
    expect([...parseAcsApiResponse(rows).get('medianHomeValue')!.keys()]).toEqual(['00501'])
  })
})

describe('parseCbsaCrosswalk', () => {
  const header = ['CBSA Code', 'Metropolitan Division Code', 'CSA Code', 'CBSA Title', 'Metropolitan/Micropolitan Statistical Area', 'Metropolitan Division Title', 'CSA Title', 'County/County Equivalent', 'State Name', 'FIPS State Code', 'FIPS County Code', 'Central/Outlying County']
  const rows = [
    ['Table with row headers in column A and column headers in row 3'],
    ['List 1. CORE BASED STATISTICAL AREAS'],
    header,
    ['35620', '35614', '408', 'New York-Newark-Jersey City, NY-NJ', 'Metropolitan Statistical Area', 'New York-Jersey City-White Plains, NY-NJ', 'New York-Newark, NY-NJ-CT-PA', 'New York County', 'New York', '36', '061', 'Central'],
    ['10100', undefined, undefined, 'Aberdeen, SD', 'Micropolitan Statistical Area', undefined, undefined, 'Brown County', 'South Dakota', '46', '013', 'Central'],
    ['Note: footer text'],
  ]

  it('maps state plus county FIPS to the CBSA code and ignores title and footer rows', () => {
    const crosswalk = parseCbsaCrosswalk(rows)
    expect(crosswalk.get('36061')).toBe('35620')
    expect(crosswalk.get('46013')).toBe('10100')
    expect(crosswalk.size).toBe(2)
  })

  it('rejects a file without the delineation header', () => {
    expect(() => parseCbsaCrosswalk([['nothing here']])).toThrow(/header/)
  })
})
