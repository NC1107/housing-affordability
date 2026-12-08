import { describe, it, expect } from 'vitest'
import { acsWindow, QUALITY } from '../../src/shared/dataContract'
import { buildRentAdjustment } from './cpi'
import {
  adjustHomeValue,
  appreciation5yr,
  buildHousingRecords,
  buildHpiSeries,
  buildPlacements,
  selectHpi,
  cleanPlaceName,
  buildTaxRates,
  effectiveTaxRate,
  parseAcsBulkGeos,
  qualityBits,
  zctaRows,
  type AcsRecord,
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

  it('names the borough for New York City ZIPs outside Manhattan', () => {
    const boroughs = [['10468', '36005', 'Bronx'], ['11215', '36047', 'Brooklyn'], ['11375', '36081', 'Queens'], ['10301', '36085', 'Staten Island'], ['10001', '36061', 'New York']]
    const countyRows = boroughs.map(([zip, fips]) => `1|${zip}|ZCTA5 ${zip}|1|1|G|B5|S|2|${fips}|X County|1|1|G|H1|A|500|0`)
    const placeRows = boroughs.map(([zip]) => `1|${zip}|ZCTA5 ${zip}|1|1|G|B5|S|4|3651000|New York city|1|1|G|C1|A|400|0`)
    const placements = buildPlacements([county.split('\n')[0], ...countyRows].join('\n'), [place.split('\n')[0], ...placeRows].join('\n'))
    for (const [zip, , name] of boroughs) expect(placements.get(zip)!.name, zip).toBe(`${name}, NY`)
  })

  it('picks the state and place covering the most land', () => {
    expect(buildPlacements(county, place).get('10001')).toEqual({ state: 'NY', countyFips: '36061', name: 'New York, NY', placeFips: '3651000' })
  })

  it('names a ZIP that lies outside every place after its county, so no ZIP is listed by number alone', () => {
    const rural = [
      `${zctaCols}|OID_COUNTY_20|GEOID_COUNTY_20|NAMELSAD_COUNTY_20|AREALAND_COUNTY_20|AREAWATER_COUNTY_20|MTFCC_COUNTY_20|CLASSFP_COUNTY_20|FUNCSTAT_COUNTY_20|AREALAND_PART|AREAWATER_PART`,
      '1|78661|ZCTA5 78661|1|1|G|B5|S|2|48055|Caldwell County|1|1|G|H1|A|500|0',
    ].join('\n')
    const none = `${zctaCols}|OID_PLACE_20|GEOID_PLACE_20|NAMELSAD_PLACE_20|AREALAND_PLACE_20|AREAWATER_PLACE_20|MTFCC_PLACE_20|CLASSFP_PLACE_20|FUNCSTAT_PLACE_20|AREALAND_PART|AREAWATER_PART`
    expect(buildPlacements(rural, none).get('78661')).toEqual({ state: 'TX', countyFips: '48055', name: 'Caldwell County, TX' })
  })

  it('strips legal suffixes from place names', () => {
    expect(cleanPlaceName('Austin city')).toBe('Austin')
    expect(cleanPlaceName('Hamden town')).toBe('Hamden')
    expect(cleanPlaceName('Beverly Hills CDP')).toBe('Beverly Hills')
  })

  it('removes exactly one legal suffix so names that end in City keep it', () => {
    expect(cleanPlaceName('Kansas City city')).toBe('Kansas City')
    expect(cleanPlaceName('Salt Lake City city')).toBe('Salt Lake City')
    expect(cleanPlaceName('Garden City village')).toBe('Garden City')
    expect(cleanPlaceName('Ellicott City CDP')).toBe('Ellicott City')
    expect(cleanPlaceName('Oklahoma City city')).toBe('Oklahoma City')
    expect(cleanPlaceName('Jersey City city')).toBe('Jersey City')
    expect(cleanPlaceName('Carson City')).toBe('Carson City')
  })

  it('strips compound government suffixes whole', () => {
    expect(cleanPlaceName('Nashville-Davidson metropolitan government (balance)')).toBe('Nashville-Davidson')
    expect(cleanPlaceName('Louisville/Jefferson County metro government (balance)')).toBe('Louisville/Jefferson County')
    expect(cleanPlaceName('Athens-Clarke County unified government (balance)')).toBe('Athens-Clarke County')
    expect(cleanPlaceName('Lexington-Fayette urban county')).toBe('Lexington-Fayette')
    expect(cleanPlaceName('Anaconda-Deer Lodge County consolidated government')).toBe('Anaconda-Deer Lodge County')
    expect(cleanPlaceName('Juneau city and borough')).toBe('Juneau')
    expect(cleanPlaceName('Boise City city')).toBe('Boise City')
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
  const acsRow = (values: Partial<AcsRecord>): AcsRecord => ({
    medianHomeValue: null, homeValueMoe: null, medianRent: null, rentMoe: null, medianHouseholdIncome: null, population: null, ...values,
  })
  const acs = new Map([
    ['10001', acsRow({ medianHomeValue: 500000, medianRent: 3000, medianHouseholdIncome: 100000 })],
    ['10002', acsRow({ medianHomeValue: 400000 })],
    ['20002', acsRow({ medianHomeValue: 300000 })],
    ['30003', acsRow({})],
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
      quality: QUALITY.LOCAL_INCOME_TAX,
      localTax: '36061',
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

describe('county and state property tax rates', () => {
  const rows = (entries: Record<string, number>) => new Map(Object.entries(entries).map(([key, estimate]) => [key, { estimate, moe: 1 }]))

  it('divides median taxes paid by median value as a percent', () => {
    expect(effectiveTaxRate(4489, 276600)).toBe(1.62)
    expect(effectiveTaxRate(null, 276600)).toBeNull()
    expect(effectiveTaxRate(0, 276600)).toBeNull()
  })

  it('drops implausible rates from tiny samples', () => {
    expect(effectiveTaxRate(10, 300000)).toBeNull()
    expect(effectiveTaxRate(30000, 300000)).toBeNull()
  })

  it('builds county and state tables and floors California at what a new buyer pays', () => {
    const rates = buildTaxRates(
      rows({ '48141': 4489, '06037': 2400 }),
      rows({ '48141': 276600, '06037': 800000 }),
      rows({ '48': 4232, '06': 3000 }),
      rows({ '48': 283800, '06': 700000 }),
      0.94,
    )
    expect(rates.county.get('48141')).toBe(1.62)
    expect(rates.county.get('06037')).toBe(1.1)
    expect(rates.state.get('TX')).toBe(1.49)
    expect(rates.state.get('CA')).toBe(1.1)
    expect(rates.national).toBe(0.94)
  })

  it('raises Florida, Michigan and big Texas counties to what a new buyer pays after the sale reassessment', () => {
    const rates = buildTaxRates(
      rows({ '12086': 3100, '12031': 1800, '26163': 1900, '48201': 4489, '48041': 2200 }),
      rows({ '12086': 430000, '12031': 270000, '26163': 160000, '48201': 276600, '48041': 230000 }),
      rows({ '12': 2500, '26': 2400, '48': 4232 }),
      rows({ '12': 340000, '26': 210000, '48': 283800 }),
      0.94,
    )
    expect(rates.county.get('12086')).toBe(1.7)
    expect(rates.county.get('12031')).toBeGreaterThan(1.3)
    expect(rates.county.get('26163')).toBe(1.76)
    expect(rates.county.get('48201')).toBe(1.8)
    expect(rates.county.get('48041')).toBe(0.96)
    expect(rates.state.get('FL')).toBeGreaterThan(1.3)
  })

  it('keeps the ACS rate when it already exceeds the new-buyer rate', () => {
    const rates = buildTaxRates(rows({ '48201': 8000 }), rows({ '48201': 300000 }), rows({}), rows({}), 0.94)
    expect(rates.county.get('48201')).toBe(2.67)
  })

  it('replaces a top-coded floor with a published estimate and marks the rate as estimated', () => {
    const rates = buildTaxRates(
      rows({ '34003': 10001, '36061': 10001, '39049': 3000 }),
      rows({ '34003': 623000, '36061': 1200000, '39049': 250000 }),
      rows({}), rows({}), 0.94,
    )
    expect([...rates.estimatedCounties]).toEqual(['34003'])
    expect([...rates.lowerBoundCounties]).toEqual(['36061'])
    expect(rates.county.get('34003')).toBe(2.18)
    expect(rates.county.get('36061')).toBe(0.83)
  })

  it('brings a published New York rate forward by the 2 percent levy cap over the county price growth', () => {
    const countyHpi = new Map([['36119', { 2021: 100, 2025: 135 }]])
    const rates = buildTaxRates(rows({ '36119': 10001 }), rows({ '36119': 900000 }), rows({}), rows({}), 0.94, { latestYear: 2025, countyHpi })
    expect(rates.county.get('36119')).toBe(2.18)
    expect([...rates.estimatedCounties]).toEqual(['36119'])
  })

  it('keeps the lower bound where the price index needed to bring a rate forward is missing', () => {
    const rates = buildTaxRates(rows({ '36119': 10001 }), rows({ '36119': 900000 }), rows({}), rows({}), 0.94)
    expect([...rates.lowerBoundCounties]).toEqual(['36119'])
    expect(rates.county.get('36119')).toBe(1.11)
  })

  it('prices Baltimore City and the Maryland counties at their published county plus State rates', () => {
    const rates = buildTaxRates(rows({ '24510': 3300, '24031': 5400 }), rows({ '24510': 230000, '24031': 560000 }), rows({}), rows({}), 0.94)
    expect(rates.county.get('24510')).toBe(2.36)
    expect(rates.county.get('24031')).toBe(1.151)
  })

  it('prices a Detroit buyer at the city homestead millage on half the market value', () => {
    const rates = buildTaxRates(rows({ '26163': 1900 }), rows({ '26163': 160000 }), rows({}), rows({}), 0.94)
    expect(rates.place.get('2622000')).toBe(3.36)
    expect(rates.county.get('26163')).toBe(1.76)
    const records = buildHousingRecords({
      acs: new Map([['48204', { medianHomeValue: 63600, homeValueMoe: 1000, medianRent: 1220, rentMoe: 50, medianHouseholdIncome: 34468, population: 20000 }]]),
      taxRates: rates,
      hpi: { zip5: new Map(), zip3: new Map(), county: new Map(), cbsa: new Map(), state: new Map() },
      placements: new Map([['48204', { state: 'MI', countyFips: '26163', name: 'Detroit, MI', placeFips: '2622000' }]]),
      centroids: new Map([['48204', { lat: 42.4, lon: -83.1 }]]),
      cbsaByCounty: new Map(),
      acsVintage: 2024,
      hpiYear: 2025,
    })
    expect(records[0].propertyTaxRate).toBe(3.36)
  })

  it('flags ZIPs in a county with a local income tax, together with the tax rate flags', () => {
    const records = buildHousingRecords({
      acs: new Map([['20878', { medianHomeValue: 800000, homeValueMoe: 10000, medianRent: 2500, rentMoe: 100, medianHouseholdIncome: 140000, population: 20000 }]]),
      hpi: { zip5: new Map(), zip3: new Map(), county: new Map(), cbsa: new Map(), state: new Map() },
      placements: new Map([['20878', { state: 'MD', countyFips: '24031' }]]),
      centroids: new Map([['20878', { lat: 39.1, lon: -77.2 }]]),
      cbsaByCounty: new Map(),
      acsVintage: 2024,
      hpiYear: 2025,
    })
    expect(records[0].quality).toBe(QUALITY.LOCAL_INCOME_TAX)
    expect(records[0].localTax).toBe('24031')
  })

  it('names the local income tax a ZIP falls under: its city, else its county, else a state-wide flag', () => {
    const placement = (state: string, countyFips: string, placeFips?: string) => ({ state, countyFips, ...(placeFips ? { placeFips } : {}) })
    const records = buildHousingRecords({
      acs: new Map(['48201', '19103', '43215', '77002'].map((zip) => [zip, { medianHomeValue: 300000, homeValueMoe: 10000, medianRent: 1500, rentMoe: 100, medianHouseholdIncome: 60000, population: 5000 }])),
      hpi: { zip5: new Map(), zip3: new Map(), county: new Map(), cbsa: new Map(), state: new Map() },
      placements: new Map([
        ['48201', placement('MI', '26163', '2622000')],
        ['19103', placement('PA', '42101', '4260000')],
        ['43215', placement('OH', '39049', '3918000')],
        ['77002', placement('TX', '48201', '4835000')],
      ]),
      centroids: new Map(['48201', '19103', '43215', '77002'].map((zip) => [zip, { lat: 40, lon: -80 }])),
      cbsaByCounty: new Map(),
      acsVintage: 2024,
      hpiYear: 2025,
    })
    const byZip = Object.fromEntries(records.map((r) => [r.zip, r.localTax]))
    expect(byZip).toEqual({ '48201': '2622000', '19103': '42101', '43215': '39' })
  })

  it('prices the City of Miami at its own millage above the county median', () => {
    const rates = buildTaxRates(rows({ '12086': 3100 }), rows({ '12086': 430000 }), rows({}), rows({}), 0.94)
    expect(rates.place.get('1245000')).toBe(1.77)
  })

  it('reads a later variable of a table by its position', () => {
    const text = ['GEO_ID|B25003_E001|B25003_M001|B25003_E002|B25003_M002', '860Z200US20006|729|180|43|47'].join('\n')
    expect(parseAcsBulkGeos(text, '860Z200US', 1).get('20006')).toEqual({ estimate: 43, moe: 47 })
  })

  it('reads county rows by their GEO_ID prefix', () => {
    const text = ['GEO_ID|B25103_E001|B25103_M001', '0400000US48|4232|19', '0500000US48201|4489|46', '860Z200US77002|5000|10'].join('\n')
    expect([...parseAcsBulkGeos(text, '0500000US').keys()]).toEqual(['48201'])
    expect(parseAcsBulkGeos(text, '0500000US').get('48201')).toEqual({ estimate: 4489, moe: 46 })
    expect(zctaRows(parseAcsBulkGeos(text, '860Z200US')).map(([zip]) => zip)).toEqual(['77002'])
  })

  it('ships the county rate, falling back to the state rate', () => {
    const records = buildHousingRecords({
      acs: new Map([
        ['77002', { medianHomeValue: 300000, homeValueMoe: 1000, medianRent: 1500, rentMoe: 50, medianHouseholdIncome: 60000, population: 5000 }],
        ['77003', { medianHomeValue: 300000, homeValueMoe: 1000, medianRent: 1500, rentMoe: 50, medianHouseholdIncome: 60000, population: 5000 }],
      ]),
      hpi: { zip5: new Map(), zip3: new Map(), county: new Map(), cbsa: new Map(), state: new Map() },
      placements: new Map([
        ['77002', { state: 'TX', countyFips: '48201' }],
        ['77003', { state: 'TX', countyFips: '48999' }],
      ]),
      centroids: new Map([['77002', { lat: 29, lon: -95 }], ['77003', { lat: 29, lon: -95 }]]),
      cbsaByCounty: new Map(),
      acsVintage: 2024,
      hpiYear: 2025,
      taxRates: { county: new Map([['48201', 1.62]]), state: new Map([['TX', 1.49]]), estimatedCounties: new Set<string>(), place: new Map<string, number>(), lowerBoundCounties: new Set(), national: 0.94 },
    })
    expect(records.map((r) => r.propertyTaxRate)).toEqual([1.62, 1.49])
  })
})

describe('ACS quality flags', () => {
  const row = (values: Partial<AcsRecord>): AcsRecord => ({
    medianHomeValue: 300000, homeValueMoe: 10000, medianRent: 1500, rentMoe: 100, medianHouseholdIncome: 60000, population: 5000, ...values,
  })

  it('flags nothing for a precise, populated ZIP', () => {
    expect(qualityBits(row({}))).toBe(0)
  })

  it('flags margins of error over 30 percent of the estimate, separately for value and rent', () => {
    expect(qualityBits(row({ homeValueMoe: 90001 }))).toBe(QUALITY.LOW_VALUE_PRECISION)
    expect(qualityBits(row({ homeValueMoe: 90000 }))).toBe(0)
    expect(qualityBits(row({ rentMoe: 451 }))).toBe(QUALITY.LOW_RENT_PRECISION)
  })

  it('flags a median value that rests on fewer than 100 owner-occupied homes, like 20006 with 43', () => {
    expect(qualityBits(row({ medianHomeValue: 250000, homeValueMoe: 32000, ownerOccupiedHomes: 43 }))).toBe(QUALITY.LOW_VALUE_PRECISION)
    expect(qualityBits(row({ ownerOccupiedHomes: 100 }))).toBe(0)
    expect(qualityBits(row({ medianHomeValue: null, homeValueMoe: null, ownerOccupiedHomes: 0 }))).toBe(0)
  })

  it('flags an older population by median age without calling it age-restricted', () => {
    expect(qualityBits(row({ medianAge: 68.3 }))).toBe(QUALITY.OLDER_POPULATION)
    expect(qualityBits(row({ medianAge: 64.9 }))).toBe(0)
    expect(qualityBits(row({ medianAge: 80 })) & QUALITY.AGE_RESTRICTED).toBe(0)
  })

  it('flags only the curated ZIPs as age-restricted, whatever their median age', () => {
    const records = buildHousingRecords({
      acs: new Map(['85373', '41845'].map((zip) => [zip, row({ medianAge: zip === '41845' ? 70 : 40 })])),
      hpi: { zip5: new Map(), zip3: new Map(), county: new Map(), cbsa: new Map(), state: new Map() },
      placements: new Map([['85373', { state: 'AZ', countyFips: '04013' }], ['41845', { state: 'KY', countyFips: '21133' }]]),
      centroids: new Map(['85373', '41845'].map((zip) => [zip, { lat: 35, lon: -100 }])),
      cbsaByCounty: new Map(),
      acsVintage: 2024,
      hpiYear: 2025,
    })
    const quality = Object.fromEntries(records.map((r) => [r.zip, r.quality ?? 0]))
    expect(quality['85373'] & QUALITY.AGE_RESTRICTED).toBeTruthy()
    expect(quality['85373'] & QUALITY.OLDER_POPULATION).toBe(0)
    expect(quality['41845'] & QUALITY.AGE_RESTRICTED).toBe(0)
    expect(quality['41845'] & QUALITY.OLDER_POPULATION).toBeTruthy()
  })

  it('flags tiny populations', () => {
    expect(qualityBits(row({ population: 499 }))).toBe(QUALITY.TINY_POPULATION)
    expect(qualityBits(row({ population: 500 }))).toBe(0)
  })

  it('flags top-coded values and stores them as the stated lower bound', () => {
    expect(qualityBits(row({ medianHomeValue: 2000001, homeValueMoe: null, medianRent: 3501, rentMoe: null, medianHouseholdIncome: 250001 }))).toBe(QUALITY.VALUE_TOP_CODED | QUALITY.RENT_TOP_CODED)
    const [record] = buildHousingRecords({
      acs: new Map([['90210', row({ medianHomeValue: 2000001, homeValueMoe: null, medianRent: 3501, rentMoe: null, medianHouseholdIncome: 250001 })]]),
      hpi: { zip5: new Map([['90210', { 2020: 100, 2022: 100, 2025: 150 }]]), zip3: new Map(), county: new Map(), cbsa: new Map(), state: new Map() },
      placements: new Map([['90210', { state: 'CA', countyFips: '06037' }]]),
      centroids: new Map([['90210', { lat: 34, lon: -118 }]]),
      cbsaByCounty: new Map(),
      acsVintage: 2024,
      hpiYear: 2025,
      rentAdjustment: { fromYear: 2022, toYear: 2026, nationalFactor: 1.2, factorByRegion: { Northeast: 1.2, Midwest: 1.2, South: 1.2, West: 1.2 } },
    })
    expect(record.medianHomeValue).toBe(2_000_000)
    expect(record.medianRent).toBe(3500)
    expect(record.quality).toBe(QUALITY.VALUE_TOP_CODED | QUALITY.RENT_TOP_CODED)
  })

  it('flags values and rents implausibly far below their county as low confidence', () => {
    const county = { value: 550000, rent: 1400 }
    expect(qualityBits(row({ medianHomeValue: 37900, homeValueMoe: 100 }), county)).toBe(QUALITY.LOW_VALUE_PRECISION)
    expect(qualityBits(row({ medianHomeValue: 12000, homeValueMoe: 100 }))).toBe(QUALITY.LOW_VALUE_PRECISION)
    expect(qualityBits(row({ medianRent: 114, rentMoe: 5 }))).toBe(QUALITY.LOW_RENT_PRECISION)
    expect(qualityBits(row({ medianRent: 350, rentMoe: 5 }), county)).toBe(QUALITY.LOW_RENT_PRECISION)
    expect(qualityBits(row({ medianHomeValue: 200000, homeValueMoe: 100 }), county)).toBe(0)
  })

  it('flags a top-coded value far out of line with the ZIP income as low confidence', () => {
    const topped = { medianHomeValue: 2000001, homeValueMoe: null }
    expect(qualityBits(row({ ...topped, medianHouseholdIncome: 99583 })) & QUALITY.LOW_VALUE_PRECISION).toBe(QUALITY.LOW_VALUE_PRECISION)
    expect(qualityBits(row({ ...topped, medianHouseholdIncome: 242006 })) & QUALITY.LOW_VALUE_PRECISION).toBe(0)
  })

  it('carries the tax lower-bound flag onto ZIPs in a top-coded county', () => {
    const [record] = buildHousingRecords({
      acs: new Map([['10583', row({})]]),
      hpi: { zip5: new Map(), zip3: new Map(), county: new Map(), cbsa: new Map(), state: new Map() },
      placements: new Map([['10583', { state: 'NY', countyFips: '36119' }]]),
      centroids: new Map([['10583', { lat: 41, lon: -73 }]]),
      cbsaByCounty: new Map(),
      acsVintage: 2024,
      hpiYear: 2025,
      taxRates: { county: new Map([['36119', 2.72]]), state: new Map(), estimatedCounties: new Set<string>(), place: new Map<string, number>(), lowerBoundCounties: new Set(['36119']), national: 0.94 },
    })
    expect(record.quality! & QUALITY.TAX_RATE_LOWER_BOUND).toBe(QUALITY.TAX_RATE_LOWER_BOUND)
  })

  it('brings rents forward by the state region factor', () => {
    const [record] = buildHousingRecords({
      acs: new Map([['43207', row({ medianRent: 1000, rentMoe: 10 })]]),
      hpi: { zip5: new Map(), zip3: new Map(), county: new Map(), cbsa: new Map(), state: new Map() },
      placements: new Map([['43207', { state: 'OH', countyFips: '39049' }]]),
      centroids: new Map([['43207', { lat: 39, lon: -82 }]]),
      cbsaByCounty: new Map(),
      acsVintage: 2024,
      hpiYear: 2025,
      rentAdjustment: { fromYear: 2022, toYear: 2026, nationalFactor: 1.1, factorByRegion: { Northeast: 1.2, Midwest: 1.16, South: 1.12, West: 1.1 } },
    })
    expect(record.medianRent).toBe(1160)
  })
})

describe('rent adjustment from BLS series', () => {
  const months = (year: number, value: number) => Array.from({ length: 12 }, (_, i) => ({ year, period: `M${String(i + 1).padStart(2, '0')}`, value: String(value) }))
  const series = () => {
    const result: Record<string, ReturnType<typeof months>> = {}
    for (const area of ['0000', '0100', '0200', '0300', '0400']) {
      result[`CUUR${area}SEHA`] = [...months(2022, 100), ...months(2024, 110), ...months(2026, 121)]
      result[`CUUR${area}SA0`] = [...months(2022, 100), ...months(2024, 105), ...months(2026, 110)]
    }
    return result
  }

  it('divides the rent index change by the all-items change survey dollars already contain', () => {
    const adjustment = buildRentAdjustment(series(), 2024, 2022)
    expect(adjustment.toYear).toBe(2026)
    expect(adjustment.nationalFactor).toBe(Number(((121 / 100) / (105 / 100)).toFixed(4)))
  })

  it('averages the months it has when the annual average is not published, and needs at least ten', () => {
    const data = series()
    data['CUUR0000SEHA'] = [...months(2022, 100), ...months(2024, 110), ...months(2026, 121).slice(0, 9)]
    expect(buildRentAdjustment(data, 2024, 2022).toYear).toBe(2024)
  })
})
