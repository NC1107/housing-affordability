import { describe, it, expect } from 'vitest'
import {
  acsWindow,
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

  it('uses the finest HPI level available, leaves the rest unadjusted, drops empty ZIPs', () => {
    const records = buildHousingRecords({ acs, hpi, placements, cbsaByCounty, acsVintage: 2024, hpiYear: 2025 })
    expect(Object.keys(records)).toEqual(['10001', '10002', '20002'])
    expect(records['10001']).toEqual({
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

  it('leaves values unadjusted when no level covers the ZIP', () => {
    const acsOnly = new Map([['99999', { medianHomeValue: 100000, medianRent: null, medianHouseholdIncome: null }]])
    const records = buildHousingRecords({ acs: acsOnly, hpi, placements, cbsaByCounty, acsVintage: 2024, hpiYear: 2025 })
    expect(records['99999'].medianHomeValue).toBe(100000)
    expect(records['99999'].hpiLevel).toBeUndefined()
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
