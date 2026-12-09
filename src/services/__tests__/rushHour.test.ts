import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { RushHourFile } from '../../shared/rushHour'
import {
  clearRushHourCache,
  estimateForZip,
  maxDriveMinutes,
  estimatedTimes,
  formatDrive,
  lookupRushHour,
  offPeakMinutes,
  RUSH_HOUR_BIAS,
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

describe('off-peak and rush hour minutes', () => {
  it('divides our route time by the built-in slowness for off-peak', () => {
    expect(RUSH_HOUR_BIAS).toBe(1.4)
    expect(offPeakMinutes(41)).toBe(29)
    expect(offPeakMinutes(0)).toBe(0)
  })

  it('Los Angeles, index 1.64: a 41 minute route is 29 off-peak and 48 at rush hour', () => {
    expect(rushMinutes(41, 1.64)).toBe(48)
  })

  it('Washington DC, index 1.31: a 41 minute route is 29 off-peak and 38 at rush hour, so Gaithersburg to DC shows a difference', () => {
    expect(rushMinutes(41, 1.31)).toBe(38)
  })

  it('Houston, index 1.36: 50 route minutes are 36 off-peak and 49 at rush hour', () => {
    expect(offPeakMinutes(50)).toBe(36)
    expect(rushMinutes(50, 1.36)).toBe(49)
  })

  it('a rural ZIP with no index has the same off-peak and rush hour time', () => {
    expect(rushMinutes(30, null)).toBe(offPeakMinutes(30))
    expect(rushMinutes(30, Number.NaN)).toBe(21)
  })

  it('never lets an index below 1 shorten the rush hour time', () => {
    expect(rushMinutes(42, 0.9)).toBe(30)
  })

  it('the last route minute the data holds, 60, is 43 off-peak and 56 at rush hour in Washington', () => {
    expect(offPeakMinutes(60)).toBe(43)
    expect(rushMinutes(60, 1.31)).toBe(56)
  })
})

describe('maxDriveMinutes', () => {
  it('stops off-peak at 40, the last whole 5 minutes that 60 route minutes covers', () => {
    expect(maxDriveMinutes(false, 1.64)).toBe(40)
    expect(maxDriveMinutes(false, null)).toBe(40)
  })

  it('lets rush hour reach 60 where the index is 1.4 or more: Los Angeles 1.64 and exactly 1.4', () => {
    expect(maxDriveMinutes(true, 1.64)).toBe(60)
    expect(maxDriveMinutes(true, 1.4)).toBe(60)
  })

  it('stops rush hour short where the index is lower: Washington 1.31 covers 56 so 55, Houston 1.36 covers 58 so 55', () => {
    expect(maxDriveMinutes(true, 1.31)).toBe(55)
    expect(maxDriveMinutes(true, 1.36)).toBe(55)
  })

  it('treats a missing or below-one index as one', () => {
    expect(maxDriveMinutes(true, null)).toBe(40)
    expect(maxDriveMinutes(true, 0.9)).toBe(40)
  })
})

describe('estimatedTimes', () => {
  const times = { '90012': 0, '90210': 41, '90001': 10 }

  it('maps every ZIP to the chosen estimate without touching the input', () => {
    expect(estimatedTimes(times, false, 1.64)).toEqual({ '90012': 0, '90210': 29, '90001': 7 })
    expect(estimatedTimes(times, true, 1.64)).toEqual({ '90012': 0, '90210': 48, '90001': 12 })
    expect(times['90210']).toBe(41)
  })
})

describe('estimateForZip', () => {
  it('reads the work ZIP urban area', () => {
    expect(estimateForZip(file, '90012')).toEqual({ tti: 1.64, areaName: 'Los Angeles-Long Beach-Anaheim CA' })
    expect(estimateForZip(file, '77002')).toEqual({ tti: 1.36, areaName: 'Houston TX' })
  })

  it('has no index for a ZIP outside the report', () => {
    expect(estimateForZip(file, '59801')).toEqual({ tti: null, areaName: null })
  })
})

describe('formatDrive', () => {
  it('says about for an estimate and names the work ZIP', () => {
    expect(formatDrive(52)).toBe('about 52 min')
    expect(formatDrive(0)).toBe('Work ZIP')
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
