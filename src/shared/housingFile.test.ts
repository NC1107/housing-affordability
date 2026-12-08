import { describe, expect, it } from 'vitest'
import { OTHER_SHARD, type DataMeta, type HousingRecord } from './dataContract'
import {
  decodeNationalFile,
  decodeSearchFile,
  decodeStateFile,
  decodeTierFile,
  encodeNationalFile,
  encodeSearchFile,
  encodeStateFile,
  encodeTierFile,
  joinHousingData,
  splitHousingData,
} from './housingFile'
import { computeAreaStats } from './housingStats'

const meta: DataMeta = { acsVintage: 2024, hpiYear: 2025, fetchedAt: '2026-01-01', sources: [] }

const records: HousingRecord[] = [
  { zip: '10001', lat: 40.7506, lon: -73.9972, state: 'NY', name: 'New York, NY', medianHomeValue: 900000, medianRent: 3000, medianHouseholdIncome: 90000, appreciation5yr: 12.5, hpiLevel: 'zip5', localTax: '36061' },
  { zip: '00501', lat: 40.8154, lon: -73.0451, state: 'NY', name: 'Holtsville, NY', medianHomeValue: null, medianRent: 1500 },
  { zip: '10002', lat: 40.7157, lon: -73.9863, state: 'NY', name: 'New York, NY', medianHomeValue: 800000, medianRent: null, hpiLevel: 'zip3', localTax: '36061' },
  { zip: '77002', lat: 29.75, lon: -95.36, state: 'TX', name: 'Houston, TX', medianHomeValue: 300000, medianRent: 1500, propertyTaxRate: 1.62, quality: 5 },
  { zip: '99999', lat: 64.5, lon: -165.25, medianHomeValue: null, medianRent: null },
]

const roundTrip = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

describe('state file', () => {
  it('round-trips records sorted by ZIP with leading zeros and absent optionals', () => {
    const decoded = decodeStateFile(roundTrip(encodeStateFile(records)))
    expect(decoded.map((r) => r.zip)).toEqual(['00501', '10001', '10002', '77002', '99999'])
    expect(decoded).toEqual([records[1], records[0], records[2], records[3], records[4]])
    expect('state' in decoded[4]).toBe(false)
    expect('medianHouseholdIncome' in decoded[2]).toBe(false)
    expect('propertyTaxRate' in decoded[1]).toBe(false)
    expect('quality' in decoded[1]).toBe(false)
    expect('localTax' in decoded[0]).toBe(false)
    expect(decoded[2].localTax).toBe('36061')
  })

  it('stores each name once and repeats only an index delta', () => {
    const file = encodeStateFile(records.slice(0, 3))
    expect(file.names).toEqual(['Holtsville, NY', 'New York, NY'])
    expect(file.nameDeltas).toEqual([0, 1, 0])
  })

  it('rounds coordinates to four decimals', () => {
    const [record] = decodeStateFile(encodeStateFile([{ zip: '10001', lat: 40.750649, lon: -73.997251, medianHomeValue: 1, medianRent: null }]))
    expect(record.lat).toBe(40.7506)
    expect(record.lon).toBe(-73.9973)
  })

  it('rejects duplicate or malformed ZIPs when encoding', () => {
    const base = { lat: 1, lon: 2, medianHomeValue: null, medianRent: null }
    expect(() => encodeStateFile([{ zip: '10001', ...base }, { zip: '10001', ...base }])).toThrow()
    expect(() => encodeStateFile([{ zip: '1001', ...base }])).toThrow()
  })

  it('rejects files with the wrong version, ragged columns or bad indexes', () => {
    const file = roundTrip(encodeStateFile(records))
    expect(() => decodeStateFile({ ...file, version: 1 })).toThrow(/version/)
    expect(() => decodeStateFile(null)).toThrow()
    expect(() => decodeStateFile({ ...file, lonDeltas: file.lonDeltas.slice(1) })).toThrow(/lonDeltas/)
    expect(() => decodeStateFile({ ...file, state: [7, 0, 0, 0, 0] })).toThrow(/out of range/)
    expect(() => decodeStateFile({ ...file, hpiLevels: ['zip9'] })).toThrow(/HPI level/)
    expect(() => decodeStateFile({ ...file, localTax: [9, 0, 0, 0, 0] })).toThrow(/out of range/)
  })
})

describe('tier file', () => {
  it('keeps only ZIPs with a value and only what tier counts read', () => {
    const decoded = decodeTierFile(roundTrip(encodeTierFile(records)))
    expect(decoded).toEqual([
      { zip: '00501', state: 'NY', medianHomeValue: null, medianRent: 1500 },
      { zip: '10001', state: 'NY', medianHomeValue: 900000, medianRent: 3000 },
      { zip: '10002', state: 'NY', medianHomeValue: 800000, medianRent: null },
      { zip: '77002', state: 'TX', medianHomeValue: 300000, medianRent: 1500, propertyTaxRate: 1.62, quality: 5 },
    ])
  })

  it('rejects ragged columns', () => {
    const file = roundTrip(encodeTierFile(records))
    expect(() => decodeTierFile({ ...file, medianRent: file.medianRent.slice(1) })).toThrow(/medianRent/)
  })
})

describe('search file', () => {
  it('lists name and state for every ZIP with a value', () => {
    expect(decodeSearchFile(roundTrip(encodeSearchFile(records)))).toEqual([
      { zip: '00501', state: 'NY', name: 'Holtsville, NY' },
      { zip: '10001', state: 'NY', name: 'New York, NY' },
      { zip: '10002', state: 'NY', name: 'New York, NY' },
      { zip: '77002', state: 'TX', name: 'Houston, TX' },
    ])
  })
})

describe('national file', () => {
  it('carries the meta and the national figures, so no state file is needed to show them', () => {
    const { file } = decodeNationalFile(roundTrip(encodeNationalFile(meta, records)))
    expect(file.meta).toEqual(meta)
    expect(file.stats).toEqual(computeAreaStats(records.filter((r) => r.medianHomeValue !== null || r.medianRent !== null)))
    expect(file.stats.zipCount).toBe(4)
  })

  it('summarizes each state with its ZIP count and bounds', () => {
    const { file } = decodeNationalFile(roundTrip(encodeNationalFile(meta, records)))
    expect(file.states.map((s) => [s.code, s.zipCount])).toEqual([['NY', 3], ['TX', 1]])
    expect(file.states[1].bounds).toEqual([-95.36, 29.75, -95.36, 29.75])
  })

  it('shifts a state that crosses the antimeridian so its bounds stay one box', () => {
    const aleutians: HousingRecord[] = [
      { zip: '99546', lat: 52, lon: 174, state: 'AK', medianHomeValue: 1, medianRent: null },
      { zip: '99501', lat: 61, lon: -150, state: 'AK', medianHomeValue: 1, medianRent: null },
    ]
    const { file } = decodeNationalFile(encodeNationalFile(meta, aleutians))
    expect(file.states[0].bounds).toEqual([-186, 52, -150, 61])
  })

  it('routes a ZIP to the state whose range holds it, and ZIPs without a state to their own shard', () => {
    const { router } = decodeNationalFile(roundTrip(encodeNationalFile(meta, records)))
    expect(router.stateOf('00501')).toBe('NY')
    expect(router.stateOf('10002')).toBe('NY')
    expect(router.stateOf('77002')).toBe('TX')
    expect(router.stateOf('99999')).toBe(OTHER_SHARD)
    expect(router.stateOf('00001')).toBeNull()
    expect(router.stateOf('abc')).toBeNull()
  })
})

describe('split and join', () => {
  it('writes one file per state plus the shard for ZIPs without one, and joins back to the same records', () => {
    const { files } = splitHousingData(meta, records)
    expect(Object.keys(files).sort()).toEqual(['housing/NY', 'housing/TX', 'housing/national', 'housing/other', 'housing/search', 'housing/tiers'])
    const { file } = decodeNationalFile(roundTrip(files['housing/national']))
    const shards = new Map(
      ['NY', 'TX', OTHER_SHARD].map((code) => [code, decodeStateFile(roundTrip(files[`housing/${code}`]))]),
    )
    expect(joinHousingData(file, shards)).toEqual([records[1], records[0], records[2], records[3], records[4]])
  })

  it('refuses to join when a shard is missing', () => {
    const { file } = decodeNationalFile(encodeNationalFile(meta, records))
    expect(() => joinHousingData(file, new Map())).toThrow(/missing/)
  })
})

describe('area stats ranges', () => {
  it('leaves low-confidence outliers out of the cheapest and priciest ends but keeps them in the count', () => {
    const stats = computeAreaStats([
      { medianHomeValue: 11_600, medianRent: 114, quality: 3 },
      { medianHomeValue: 150_000, medianRent: 900 },
      { medianHomeValue: 400_000, medianRent: 1_800 },
      { medianHomeValue: 2_000_000, medianRent: 3_500, quality: 24 },
    ])
    expect(stats.zipCount).toBe(4)
    expect([stats.minHomeValue, stats.maxHomeValue]).toEqual([150_000, 2_000_000])
    expect([stats.minRent, stats.maxRent]).toEqual([900, 3_500])
  })
})
