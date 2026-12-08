import { existsSync, readFileSync, readdirSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import manifest from '../src/data/dataManifest.json'
import { readHousingData } from '../src/data/housingFile'
import {
  HOUSING_NATIONAL_KEY,
  HOUSING_SEARCH_KEY,
  HOUSING_TIERS_KEY,
  HPI_LEVELS,
  QUALITY,
  housingShardKey,
  isLocalIncomeTaxZip,
  resolveDataFile,
} from '../src/shared/dataContract'
import { decodeNationalFile, decodeSearchFile, decodeStateFile, decodeTierFile, shardCodes } from '../src/shared/housingFile'
import { computeAreaStats } from '../src/shared/housingStats'
import { RUSH_HOUR_KEY, urbanAreaOfZip, type RushHourFile } from '../src/shared/rushHour'
import { PUBLIC_DATA_DIR } from './lib/dataFiles'

const { meta, records } = readHousingData()

describe('shipped housing data', () => {
  it('has ZIP keys that are unique, sorted five-digit strings', () => {
    const zips = records.map((r) => r.zip)
    expect(zips.every((zip) => /^\d{5}$/.test(zip))).toBe(true)
    expect(new Set(zips).size).toBe(zips.length)
    expect(zips).toEqual([...zips].sort())
    expect(zips.length).toBeGreaterThan(30000)
  })

  it('has coordinates on the globe, including Pacific territories and the Aleutians', () => {
    for (const { zip, lat, lon } of records) {
      expect(lat, zip).toBeGreaterThan(-20)
      expect(lat, zip).toBeLessThan(72)
      expect(Math.abs(lon), zip).toBeLessThanOrEqual(180)
    }
  })

  it('keeps values in plausible ranges', () => {
    for (const r of records) {
      if (r.medianHomeValue !== null) expect(r.medianHomeValue, r.zip).toBeGreaterThan(0)
      if (r.medianRent !== null) expect(r.medianRent, r.zip).toBeGreaterThan(0)
      if (r.medianHouseholdIncome !== undefined) expect(r.medianHouseholdIncome, r.zip).toBeGreaterThan(0)
      if (r.appreciation5yr !== undefined) expect(r.appreciation5yr, r.zip).toBeGreaterThan(-100)
      if (r.hpiLevel !== undefined) expect(HPI_LEVELS).toContain(r.hpiLevel)
      if (r.state !== undefined) expect(r.state, r.zip).toMatch(/^[A-Z]{2}$/)
    }
  })

  it('covers most ZIPs with a home value, a state and a place name', () => {
    const share = (predicate: (r: (typeof records)[number]) => boolean) => records.filter(predicate).length / records.length
    expect(share((r) => r.medianHomeValue !== null)).toBeGreaterThan(0.85)
    expect(share((r) => r.state !== undefined)).toBeGreaterThan(0.99)
    expect(share((r) => r.name !== undefined)).toBeGreaterThan(0.8)
    expect(records.filter((r) => r.state !== undefined && r.name === undefined).map((r) => r.zip)).toEqual([])
    expect(records.find((r) => r.zip === '78661')!.name).toMatch(/, TX$/)
  })

  it('keeps City in the names of cities whose name ends with it', () => {
    const name = (zip: string) => records.find((r) => r.zip === zip)!.name
    expect(name('64105')).toBe('Kansas City, MO')
    expect(name('73102')).toBe('Oklahoma City, OK')
    expect(name('84101')).toBe('Salt Lake City, UT')
    expect(name('07302')).toBe('Jersey City, NJ')
    expect(name('11530')).toBe('Garden City, NY')
    expect(name('89701')).toBe('Carson City, NV')
    const truncated = records.filter((r) => /^(Oklahoma|Salt Lake|Daly|Sioux|New), [A-Z]{2}$/.test(r.name ?? ''))
    expect(truncated.map((r) => `${r.zip} ${r.name}`)).toEqual([])
  })

  it('records the data vintages', () => {
    expect(meta.acsVintage).toBeGreaterThan(2020)
    expect(meta.hpiYear).toBeGreaterThanOrEqual(meta.acsVintage!)
    expect(meta.fetchedAt).toMatch(/^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/)
    expect(meta.sources.length).toBeGreaterThan(0)
  })
})

describe('local costs and quality flags in the shipped data', () => {
  it('ships a state insurance and property tax table for every state with ZIPs, with a cited source', () => {
    const tables = meta.localCosts!
    expect(tables).toBeDefined()
    const states = new Set(records.map((r) => r.state).filter((s): s is string => !!s && s !== 'PR'))
    for (const state of states) {
      expect(tables.stateInsurance[state], state).toBeGreaterThan(500)
      expect(tables.stateTaxRate[state], state).toBeGreaterThan(0.1)
    }
    expect(tables.insuranceSource.url).toMatch(/^https:\/\/content\.naic\.org\//)
    expect(tables.nationalTaxRate).toBeGreaterThan(0.5)
  })

  it('gives most ZIPs a plausible county or state property tax rate', () => {
    const withRate = records.filter((r) => r.propertyTaxRate !== undefined)
    expect(withRate.length / records.length).toBeGreaterThan(0.9)
    for (const r of withRate) {
      expect(r.propertyTaxRate!, r.zip).toBeGreaterThanOrEqual(0.05)
      expect(r.propertyTaxRate!, r.zip).toBeLessThanOrEqual(4)
    }
  })

  it('reflects what the sources say for Harris County, TX and a California county', () => {
    expect(records.find((r) => r.zip === '77002')!.propertyTaxRate).toBeGreaterThan(1.4)
    expect(records.find((r) => r.zip === '90210')!.propertyTaxRate).toBeGreaterThanOrEqual(1.1)
  })

  it('prices a new buyer in Miami-Dade, Houston and Scarsdale at what the reassessed or top-coded sources imply', () => {
    const rate = (zip: string) => records.find((r) => r.zip === zip)!.propertyTaxRate!
    expect(rate('33131')).toBeGreaterThan(1.5)
    expect(rate('33131')).toBeLessThan(1.9)
    expect(rate('77002')).toBeGreaterThanOrEqual(1.8)
    expect(rate('10583')).toBeGreaterThan(2)
  })

  it('prices a new buyer in Detroit, Baltimore and Miami at the city and county millage that applies to them', () => {
    const rate = (zip: string) => records.find((r) => r.zip === zip)!.propertyTaxRate!
    expect(rate('48204')).toBeGreaterThan(3.3)
    expect(rate('48204')).toBeLessThan(3.5)
    expect(rate('21201')).toBeCloseTo(2.36, 2)
    expect(rate('33130')).toBeGreaterThan(1.7)
    expect(rate('48104')).toBeGreaterThanOrEqual(1.76)
  })

  it('shows estimates, not floors, where a published county rate replaced the survey figure', () => {
    const quality = (zip: string) => records.find((r) => r.zip === zip)!.quality ?? 0
    expect(quality('10583') & QUALITY.TAX_RATE_ESTIMATED).toBeTruthy()
    expect(quality('10583') & QUALITY.TAX_RATE_LOWER_BOUND).toBe(0)
    expect(records.find((r) => r.zip === '10583')!.propertyTaxRate).toBeLessThan(2.72)
    expect(quality('11530') & QUALITY.TAX_RATE_LOWER_BOUND).toBeTruthy()
  })

  it('flags ZIPs in counties with a local income tax that take-home leaves out', () => {
    const flagged = (zip: string) => isLocalIncomeTaxZip(records.find((r) => r.zip === zip)!.quality)
    for (const zip of ['20878', '21201', '20745', '10001', '11201']) expect(flagged(zip), zip).toBe(true)
    for (const zip of ['77002', '22201', '10583']) expect(flagged(zip), zip).toBe(false)
    for (const zip of ['48201', '19103', '43207', '64105']) expect(flagged(zip), zip).toBe(true)
  })

  it('prices Harper Woods, Miami-Dade and the District of Columbia at their cited rates', () => {
    const rate = (zip: string) => records.find((r) => r.zip === zip)!.propertyTaxRate!
    expect(rate('48225')).toBeGreaterThan(3.5)
    expect(rate('20011')).toBeGreaterThan(0.7)
    expect(rate('20011')).toBeLessThan(0.78)
  })

  it('names the borough for New York City ZIPs outside Manhattan', () => {
    const name = (zip: string) => records.find((r) => r.zip === zip)!.name
    expect(name('10468')).toBe('Bronx, NY')
    expect(name('11215')).toBe('Brooklyn, NY')
    expect(name('11375')).toBe('Queens, NY')
    expect(name('10301')).toBe('Staten Island, NY')
    expect(name('10001')).toBe('New York, NY')
  })

  it('names the local income tax locality of a ZIP', () => {
    const id = (zip: string) => records.find((r) => r.zip === zip)!.localTax
    expect(id('48201')).toBe('2622000')
    expect(id('21201')).toBe('24510')
    expect(id('11215')).toBe('36047')
    expect(id('10468')).toBe('36005')
    expect(id('19103')).toBe('42101')
    expect(id('43215')).toBe('39')
    expect(id('49503')).toBe('2634000')
    expect(id('77002')).toBeUndefined()
  })

  it('flags thin business-district ZIPs and retirement communities', () => {
    const quality = (zip: string) => records.find((r) => r.zip === zip)!.quality ?? 0
    expect(quality('20006') & QUALITY.LOW_VALUE_PRECISION).toBeTruthy()
    for (const zip of ['08759', '85351', '85373', '85375', '32162', '92637', '08757']) expect(quality(zip) & QUALITY.AGE_RESTRICTED, zip).toBeTruthy()
    expect(quality('10001') & QUALITY.AGE_RESTRICTED).toBe(0)
  })

  it('marks an older population by median age without calling it age-restricted', () => {
    const quality = (zip: string) => records.find((r) => r.zip === zip)!.quality ?? 0
    for (const zip of ['41845', '49961', '13333', '85118']) {
      expect(quality(zip) & QUALITY.OLDER_POPULATION, zip).toBeTruthy()
      expect(quality(zip) & QUALITY.AGE_RESTRICTED, zip).toBe(0)
    }
  })

  it('flags ZIPs in counties with a top-coded median tax as a lower bound', () => {
    const lowerBound = (zip: string) => (records.find((r) => r.zip === zip)!.quality ?? 0) & QUALITY.TAX_RATE_LOWER_BOUND
    for (const zip of ['11530', '94301']) expect(lowerBound(zip), zip).toBeTruthy()
    expect(lowerBound('77002')).toBe(0)
  })

  it('flags implausibly cheap values and rents as low confidence', () => {
    const quality = (zip: string) => records.find((r) => r.zip === zip)!.quality ?? 0
    for (const zip of ['10475', '58204']) expect(quality(zip) & QUALITY.LOW_VALUE_PRECISION, zip).toBeTruthy()
    const cheap = records.filter((r) => r.medianHomeValue !== null && r.medianHomeValue < 30000 && ((r.quality ?? 0) & QUALITY.LOW_VALUE_PRECISION) === 0)
    expect(cheap).toEqual([])
  })

  it('stores top-coded figures as the stated lower bound and flags them', () => {
    const topValue = records.filter((r) => ((r.quality ?? 0) & QUALITY.VALUE_TOP_CODED) !== 0)
    const topRent = records.filter((r) => ((r.quality ?? 0) & QUALITY.RENT_TOP_CODED) !== 0)
    expect(topValue.length).toBeGreaterThan(20)
    expect(topRent.length).toBeGreaterThan(20)
    expect(topValue.every((r) => r.medianHomeValue === 2_000_000)).toBe(true)
    expect(topRent.every((r) => r.medianRent === 3_500)).toBe(true)
  })

  it('flags ZIPs with wide margins of error or tiny populations', () => {
    const flagged = records.filter((r) => ((r.quality ?? 0) & (QUALITY.LOW_VALUE_PRECISION | QUALITY.LOW_RENT_PRECISION | QUALITY.TINY_POPULATION)) !== 0)
    expect(flagged.length).toBeGreaterThan(1000)
  })

  it('brings rents forward by a plausible regional factor', () => {
    const { rentAdjustment } = meta
    expect(rentAdjustment).toBeDefined()
    for (const factor of Object.values(rentAdjustment!.factorByRegion)) {
      expect(factor).toBeGreaterThan(1)
      expect(factor).toBeLessThan(1.4)
    }
  })
})

describe('data manifest', () => {
  const files = Object.entries(manifest.files)

  it('names fingerprinted files that exist and nothing else lingers', () => {
    expect(files.length).toBeGreaterThan(100)
    for (const [key, name] of files) {
      expect(name, key).toMatch(new RegExp(`^${key}\\.[0-9a-f]{10}\\.json$`))
      expect(existsSync(join(PUBLIC_DATA_DIR, name)), name).toBe(true)
    }
    const shipped = [PUBLIC_DATA_DIR, join(PUBLIC_DATA_DIR, 'zcta'), join(PUBLIC_DATA_DIR, 'housing')]
      .flatMap((dir) => readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(dir, e.name)))
      .filter((path) => path.endsWith('.json'))
    expect(shipped.length).toBe(files.length)
  })

  it('has a polygon file for every state that has ZIPs, with non-null geometries', () => {
    const states = new Set(records.map((r) => r.state).filter(Boolean))
    for (const state of states) expect(manifest.files, state).toHaveProperty(`zcta/${state}`)
    const sample = JSON.parse(readFileSync(join(PUBLIC_DATA_DIR, resolveDataFile(manifest, 'zcta/CO')), 'utf8')) as GeoJSON.FeatureCollection
    expect(sample.features.length).toBeGreaterThan(300)
    expect(sample.features.every((f) => f.geometry !== null && /^\d{5}$/.test(f.properties?.zip))).toBe(true)
  })

  it('ships the US state boundaries', () => {
    const states = JSON.parse(readFileSync(join(PUBLIC_DATA_DIR, resolveDataFile(manifest, 'us-states')), 'utf8')) as GeoJSON.FeatureCollection
    expect(states.features.length).toBeGreaterThanOrEqual(51)
  })
})

describe('commute data when present', () => {
  const dir = join(PUBLIC_DATA_DIR, 'commute')
  const shards = existsSync(dir) ? readdirSync(dir).filter((f) => /^\d{3}\.json$/.test(f)) : []

  it.skipIf(shards.length === 0)('lists each work ZIP at zero minutes in its own shard', () => {
    const known = new Set(records.map((r) => r.zip))
    for (const file of shards.slice(0, 20)) {
      const shard = JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<string, Record<string, number>>
      for (const [work, times] of Object.entries(shard)) {
        expect(known.has(work), work).toBe(true)
        expect(times[work], work).toBe(0)
        expect(Object.values(times).every((m) => Number.isInteger(m) && m >= 0 && m <= 60)).toBe(true)
      }
    }
  })
})

describe('split housing files', () => {
  const readJson = (key: string) => JSON.parse(readFileSync(join(PUBLIC_DATA_DIR, resolveDataFile(manifest, key)), 'utf8')) as unknown
  const { file: national, router } = decodeNationalFile(readJson(HOUSING_NATIONAL_KEY))
  const withValue = records.filter((r) => r.medianHomeValue !== null || r.medianRent !== null)

  it('has a state file for every state in the national file, each holding exactly its ZIPs', () => {
    for (const code of shardCodes(national)) {
      const shard = decodeStateFile(readJson(housingShardKey(code)))
      const expected = records.filter((r) => (r.state ?? 'other') === code)
      expect(shard, code).toEqual(expected)
    }
    expect(national.states.reduce((sum, state) => sum + state.zipCount, 0) + records.filter((r) => !r.state).length).toBe(records.length)
  })

  it('routes every ZIP to the state file that holds it', () => {
    for (const record of records) expect(router.stateOf(record.zip), record.zip).toBe(record.state ?? 'other')
  })

  it('ships national figures equal to those computed from every ZIP, so the national view needs no tier file without income', () => {
    expect(national.stats).toEqual(computeAreaStats(withValue))
  })

  it('ships tier inputs equal to the full records for every ZIP with a value', () => {
    const tiers = decodeTierFile(readJson(HOUSING_TIERS_KEY))
    expect(tiers).toHaveLength(withValue.length)
    tiers.forEach((tier, i) => {
      const record = withValue[i]
      expect(tier.zip).toBe(record.zip)
      expect(tier.state).toBe(record.state)
      expect(tier.medianHomeValue).toBe(record.medianHomeValue)
      expect(tier.medianRent).toBe(record.medianRent)
      expect(tier.propertyTaxRate).toBe(record.propertyTaxRate)
      expect(tier.quality).toBe(record.quality)
    })
  })

  it('ships a search index with the same ZIPs, names and states', () => {
    const search = decodeSearchFile(readJson(HOUSING_SEARCH_KEY))
    expect(search).toEqual(withValue.map((r) => ({ zip: r.zip, ...(r.state ? { state: r.state } : {}), ...(r.name ? { name: r.name } : {}) })))
  })
})

describe('shipped rush hour data', () => {
  const rushHour = JSON.parse(readFileSync(join(PUBLIC_DATA_DIR, resolveDataFile(manifest, RUSH_HOUR_KEY)), 'utf8')) as RushHourFile

  it('maps metro ZIPs to the published Travel Time Index of their urban area', () => {
    const tti = (zip: string) => urbanAreaOfZip(rushHour, zip)?.tti
    expect(tti('20001')).toBe(1.31)
    expect(tti('90012')).toBe(1.64)
    expect(tti('77002')).toBe(1.36)
    expect(tti('80202')).toBe(1.35)
    expect(tti('59801')).toBe(1.15)
  })

  it('gives a metropolitan area the report does not list the average of its other areas', () => {
    expect(rushHour.areas[0]).toEqual(['Other urban areas, report average', rushHour.remainingTti])
    expect(rushHour.remainingTti).toBe(1.12)
    expect(rushHour.nationalTti).toBe(1.26)
  })

  it('keeps runs sorted and non-overlapping, with every index pointing at an area', () => {
    for (const [i, [first, last, index]] of rushHour.runs.entries()) {
      expect(first).toBeLessThanOrEqual(last)
      expect(rushHour.areas[index]).toBeDefined()
      if (i > 0) expect(first).toBeGreaterThan(rushHour.runs[i - 1][1])
    }
  })

  it('covers the metropolitan half of ZIPs, leaving rural ones without an adjustment', () => {
    const covered = records.filter((r) => urbanAreaOfZip(rushHour, r.zip) !== null).length
    expect(covered / records.length).toBeGreaterThan(0.45)
    expect(covered).toBeLessThan(records.length)
  })
})
