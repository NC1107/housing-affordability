import type { CpiRegion, RentAdjustment } from '../../src/shared/dataContract'

export const CPI_REGIONS: readonly CpiRegion[] = ['Northeast', 'Midwest', 'South', 'West']

const REGION_AREA_CODE: Record<CpiRegion | 'US', string> = {
  US: '0000',
  Northeast: '0100',
  Midwest: '0200',
  South: '0300',
  West: '0400',
}

export const BLS_API_URL = 'https://api.bls.gov/publicAPI/v1/timeseries/data/'

/** CPI-U "Rent of primary residence" (SEHA) and "All items" (SA0), not seasonally adjusted. */
export const rentSeriesId = (area: CpiRegion | 'US') => `CUUR${REGION_AREA_CODE[area]}SEHA`
export const allItemsSeriesId = (area: CpiRegion | 'US') => `CUUR${REGION_AREA_CODE[area]}SA0`

/** Census regions, which are the geography BLS publishes regional CPI for. */
const STATES_BY_REGION: Record<CpiRegion, string> = {
  Northeast: 'CT ME MA NH RI VT NJ NY PA',
  Midwest: 'IL IN MI OH WI IA KS MN MO NE ND SD',
  South: 'DE DC FL GA MD NC SC VA WV AL KY MS TN AR LA OK TX',
  West: 'AZ CO ID MT NV NM UT WY AK CA HI OR WA',
}

export const REGION_BY_STATE: ReadonlyMap<string, CpiRegion> = new Map(
  CPI_REGIONS.flatMap((region) => STATES_BY_REGION[region].split(' ').map((state): [string, CpiRegion] => [state, region])),
)

export interface BlsObservation {
  year: number
  period: string
  value: string
}

export type BlsSeries = Record<string, BlsObservation[]>

const MIN_MONTHS_FOR_YEAR = 10

/** BLS publishes an annual average as period M13 when it has every month; otherwise average the months it has. */
export function annualAverage(observations: readonly BlsObservation[], year: number): number | null {
  const ofYear = observations.filter((o) => o.year === year)
  const published = ofYear.find((o) => o.period === 'M13')
  const publishedValue = published ? Number(published.value) : NaN
  if (Number.isFinite(publishedValue)) return publishedValue
  const months = ofYear
    .filter((o) => /^M(0[1-9]|1[0-2])$/.test(o.period))
    .map((o) => Number(o.value))
    .filter((v) => Number.isFinite(v) && v > 0)
  if (months.length < MIN_MONTHS_FOR_YEAR) return null
  return months.reduce((sum, v) => sum + v, 0) / months.length
}

export function parseBlsResponse(body: unknown): BlsSeries {
  const response = body as { status?: string; message?: string[]; Results?: { series?: Array<{ seriesID: string; data: Array<{ year: string; period: string; value: string }> }> } }
  if (response?.status !== 'REQUEST_SUCCEEDED' || !response.Results?.series) {
    throw new Error(`BLS request failed: ${response?.status} ${(response?.message ?? []).join('; ')}`)
  }
  const result: BlsSeries = {}
  for (const series of response.Results.series) {
    result[series.seriesID] = series.data.map((d) => ({ year: Number(d.year), period: d.period, value: d.value }))
  }
  return result
}

export function latestCompleteYear(series: BlsSeries, ids: readonly string[], notBefore: number): number | null {
  let latest: number | null = null
  const years = new Set(ids.flatMap((id) => (series[id] ?? []).map((o) => o.year)))
  for (const year of [...years].sort((a, b) => b - a)) {
    if (year < notBefore) break
    if (ids.every((id) => annualAverage(series[id] ?? [], year) !== null)) {
      latest = year
      break
    }
  }
  return latest
}

function factorFor(series: BlsSeries, area: CpiRegion | 'US', fromYear: number, midpointYear: number, toYear: number): number {
  const rent = series[rentSeriesId(area)] ?? []
  const all = series[allItemsSeriesId(area)] ?? []
  const rentFrom = annualAverage(rent, midpointYear)
  const rentTo = annualAverage(rent, toYear)
  const allMid = annualAverage(all, midpointYear)
  const allEnd = annualAverage(all, fromYear)
  if (rentFrom === null || rentTo === null || allMid === null || allEnd === null) {
    throw new Error(`BLS series for ${area} lacks ${midpointYear}, ${fromYear} or ${toYear}`)
  }
  return (rentTo / rentFrom) / (allEnd / allMid)
}

/**
 * ACS 5-year rents are stated in dollars of the vintage year, deflated with the all-items CPI.
 * Bringing them forward with the rent index alone would count that inflation twice, so the
 * all-items change from the survey midpoint to the vintage year is taken back out.
 */
export function buildRentAdjustment(series: BlsSeries, vintage: number, midpointYear: number): RentAdjustment {
  const ids = [US_AREA, ...CPI_REGIONS].flatMap((area) => [rentSeriesId(area), allItemsSeriesId(area)])
  const toYear = latestCompleteYear(series, ids, vintage)
  if (toYear === null) throw new Error('BLS CPI has no complete year at or after the ACS vintage')
  const round = (v: number) => Math.round(v * 10_000) / 10_000
  return {
    fromYear: midpointYear,
    toYear,
    nationalFactor: round(factorFor(series, 'US', vintage, midpointYear, toYear)),
    factorByRegion: Object.fromEntries(
      CPI_REGIONS.map((region) => [region, round(factorFor(series, region, vintage, midpointYear, toYear))]),
    ) as RentAdjustment['factorByRegion'],
  }
}

const US_AREA = 'US' as const

export function rentFactorForState(adjustment: RentAdjustment, state: string | undefined): number {
  const region = state ? REGION_BY_STATE.get(state) : undefined
  return region ? adjustment.factorByRegion[region] : adjustment.nationalFactor
}

export function allSeriesIds(): string[] {
  return [US_AREA, ...CPI_REGIONS].flatMap((area) => [rentSeriesId(area), allItemsSeriesId(area)])
}
