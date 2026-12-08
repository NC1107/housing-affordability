import { describe, expect, it } from 'vitest'
import type { DataMeta, HousingRecord } from './dataContract'
import { decodeHousingFile, encodeHousingFile } from './housingFile'

const meta: DataMeta = { acsVintage: 2024, hpiYear: 2025, fetchedAt: '2026-01-01', sources: [] }

const records: HousingRecord[] = [
  { zip: '10001', lat: 40.7506, lon: -73.9972, state: 'NY', name: 'New York, NY', medianHomeValue: 900000, medianRent: 3000, medianHouseholdIncome: 90000, appreciation5yr: 12.5, hpiLevel: 'zip5' },
  { zip: '00501', lat: 40.8154, lon: -73.0451, state: 'NY', name: 'Holtsville, NY', medianHomeValue: null, medianRent: 1500 },
  { zip: '10002', lat: 40.7157, lon: -73.9863, state: 'NY', name: 'New York, NY', medianHomeValue: 800000, medianRent: null, hpiLevel: 'zip3' },
  { zip: '99999', lat: 64.5, lon: -165.25, medianHomeValue: null, medianRent: null },
]

describe('housing file', () => {
  it('round-trips records sorted by ZIP with leading zeros and absent optionals', () => {
    const { meta: decodedMeta, records: decoded } = decodeHousingFile(JSON.parse(JSON.stringify(encodeHousingFile(meta, records))))
    expect(decodedMeta).toEqual(meta)
    expect(decoded.map((r) => r.zip)).toEqual(['00501', '10001', '10002', '99999'])
    expect(decoded).toEqual([records[1], records[0], records[2], records[3]])
    expect('state' in decoded[3]).toBe(false)
    expect('medianHouseholdIncome' in decoded[2]).toBe(false)
  })

  it('round-trips the local property tax rate and quality bits', () => {
    const withExtras: HousingRecord[] = [
      { zip: '77002', lat: 29.75, lon: -95.36, state: 'TX', medianHomeValue: 300000, medianRent: 1500, propertyTaxRate: 1.62, quality: 5 },
      { zip: '77003', lat: 29.74, lon: -95.34, state: 'TX', medianHomeValue: 200000, medianRent: null },
    ]
    const { records: decoded } = decodeHousingFile(JSON.parse(JSON.stringify(encodeHousingFile(meta, withExtras))))
    expect(decoded).toEqual(withExtras)
    expect('propertyTaxRate' in decoded[1]).toBe(false)
    expect('quality' in decoded[1]).toBe(false)
  })

  it('carries the local cost tables and rent adjustment in the meta', () => {
    const rich: DataMeta = {
      ...meta,
      localCosts: { stateInsurance: { TX: 2864 }, stateTaxRate: { TX: 1.49 }, nationalInsurance: 1737, nationalTaxRate: 0.94, insuranceSource: { name: 'NAIC', url: 'https://example.test', license: 'x', year: 2023 } },
      rentAdjustment: { fromYear: 2022, toYear: 2026, nationalFactor: 1.1, factorByRegion: { Northeast: 1.1, Midwest: 1.1, South: 1.1, West: 1.1 } },
    }
    expect(decodeHousingFile(JSON.parse(JSON.stringify(encodeHousingFile(rich, records)))).meta).toEqual(rich)
  })

  it('stores each name once and repeats only an index delta', () => {
    const file = encodeHousingFile(meta, records)
    expect(file.names).toEqual(['Holtsville, NY', 'New York, NY'])
    expect(file.nameDeltas).toEqual([0, 1, 0, null])
  })

  it('rounds coordinates to four decimals', () => {
    const [record] = decodeHousingFile(encodeHousingFile(meta, [{ zip: '10001', lat: 40.750649, lon: -73.997251, medianHomeValue: 1, medianRent: null }])).records
    expect(record.lat).toBe(40.7506)
    expect(record.lon).toBe(-73.9973)
  })

  it('rejects duplicate or malformed ZIPs when encoding', () => {
    const base = { lat: 1, lon: 2, medianHomeValue: null, medianRent: null }
    expect(() => encodeHousingFile(meta, [{ zip: '10001', ...base }, { zip: '10001', ...base }])).toThrow()
    expect(() => encodeHousingFile(meta, [{ zip: '1001', ...base }])).toThrow()
  })

  it('rejects files with the wrong version, ragged columns or bad indexes', () => {
    const file = JSON.parse(JSON.stringify(encodeHousingFile(meta, records)))
    expect(() => decodeHousingFile({ ...file, version: 1 })).toThrow(/version/)
    expect(() => decodeHousingFile(null)).toThrow()
    expect(() => decodeHousingFile({ ...file, lonDeltas: file.lonDeltas.slice(1) })).toThrow(/lonDeltas/)
    expect(() => decodeHousingFile({ ...file, state: [7, 0, 0, 0] })).toThrow(/out of range/)
    expect(() => decodeHousingFile({ ...file, hpiLevels: ['zip9'] })).toThrow(/HPI level/)
  })
})
