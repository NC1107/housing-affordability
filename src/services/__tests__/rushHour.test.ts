import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RushHourFile } from '../../shared/rushHour'
import {
  applyRushHour,
  clearRushHourCache,
  formatDrive,
  estimateForZip,
  lookupRushHour,
  RUSH_HOUR_BIAS,
  rushHourFactor,
  rushMinutes,
} from '../rushHour'

const file: RushHourFile = {
  edition: 'test',
  year: 2024,
  nationalTti: 1.26,
  remainingTti: 1.12,
  areas: [
    ['Other urban areas, report average', 1.12],
    ['Los Angeles-Long Beach-Anaheim CA', 1.64],
    ['Houston TX', 1.36],
  ],
  runs: [
    [77001, 77999, 2],
    [90001, 91000, 1],
  ],
}

describe('rush hour minutes', () => {
  it('divides the index by the built-in slowness: Los Angeles 1.64 over 1.4 turns 41 minutes into 48', () => {
    expect(RUSH_HOUR_BIAS).toBe(1.4)
    expect(rushHourFactor(1.64)).toBe(1.171)
    expect(rushMinutes(41, rushHourFactor(1.64))).toBe(48)
  })

  it('leaves a time alone where the index is below the built-in slowness: Houston 1.36 keeps 50 minutes', () => {
    expect(rushHourFactor(1.36)).toBe(1)
    expect(rushMinutes(50, rushHourFactor(1.36))).toBe(50)
  })

  it('scales exactly when the index is a clean multiple: 1.82 over 1.4 is 1.3, so 40 minutes becomes 52', () => {
    expect(rushHourFactor(1.82)).toBe(1.3)
    expect(rushMinutes(40, 1.3)).toBe(52)
  })

  it('applies no adjustment without an index', () => {
    expect(rushHourFactor(null)).toBe(1)
    expect(rushHourFactor(Number.NaN)).toBe(1)
  })

  it('rescales every ZIP in a map without touching the input', () => {
    const times = { '90012': 0, '90210': 41, '90001': 10 }
    expect(applyRushHour(times, 1.3)).toEqual({ '90012': 0, '90210': 53, '90001': 13 })
    expect(applyRushHour(times, 1)).toEqual(times)
    expect(times['90210']).toBe(41)
  })
})

describe('estimateForZip', () => {
  it('reads the work ZIP urban area', () => {
    expect(estimateForZip(file, '90012')).toEqual({ factor: 1.171, tti: 1.64, areaName: 'Los Angeles-Long Beach-Anaheim CA' })
    expect(estimateForZip(file, '77002')).toEqual({ factor: 1, tti: 1.36, areaName: 'Houston TX' })
  })

  it('leaves a ZIP outside the report unadjusted', () => {
    expect(estimateForZip(file, '59801')).toEqual({ factor: 1, tti: null, areaName: null })
  })
})

describe('formatDrive', () => {
  it('says about for a rush hour estimate and names the work ZIP', () => {
    expect(formatDrive(52, true)).toBe('about 52 min')
    expect(formatDrive(41, false)).toBe('41 min')
    expect(formatDrive(0, true)).toBe('Work ZIP')
  })
})

describe('lookupRushHour', () => {
  beforeEach(() => clearRushHourCache())
  afterEach(() => vi.unstubAllGlobals())

  it('fetches the file once for any number of work ZIPs', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(Response.json(file)))
    vi.stubGlobal('fetch', fetchMock)
    const first = await lookupRushHour('90012')
    const second = await lookupRushHour('77002')
    expect(first).toMatchObject({ status: 'ready', estimate: { tti: 1.64 } })
    expect(second).toMatchObject({ status: 'ready', estimate: { tti: 1.36 } })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('reports unavailable on a failure and tries again next time', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(Response.json(file))
    vi.stubGlobal('fetch', fetchMock)
    expect(await lookupRushHour('90012')).toEqual({ status: 'unavailable' })
    expect((await lookupRushHour('90012')).status).toBe('ready')
  })

  it('treats a malformed file as unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(Response.json({ nope: true }))))
    expect(await lookupRushHour('90012')).toEqual({ status: 'unavailable' })
  })
})
