import type { StateCode } from './tax'
import { calculateFullMonthlyPayment, type PaymentBreakdown } from './mortgage'
import { FALLBACK_LOCAL_COSTS, type LocalCosts } from './localCosts'
import { makeMetroInputs, median, type MetroZip, type ZipPick } from './metro'
import { isReliable, isTaxRateEstimated, isTaxRateLowerBound, isTopCoded } from '../shared/dataContract'

/** Bands of ZIP home value as a share of the metro median, so every metro is read on the same scale. */
const VALUE_BANDS = [
  { label: 'Under 60% of the median', min: 0, max: 0.6 },
  { label: '60% to 90%', min: 0.6, max: 0.9 },
  { label: '90% to 110%', min: 0.9, max: 1.1 },
  { label: '110% to 150%', min: 1.1, max: 1.5 },
  { label: '150% to 250%', min: 1.5, max: 2.5 },
  { label: 'Over 250%', min: 2.5, max: Infinity },
] as const

const NEAR_RENT_RATIO = 1.25
const REFERENCE_INCOME = 100_000

export interface Percentiles {
  p10: number
  p25: number
  p50: number
  p75: number
  p90: number
}

export interface ValueBand {
  label: string
  count: number
  share: number
}

export interface MetroInsights {
  values: Percentiles | null
  rents: Percentiles | null
  /** The 90th over the 10th percentile ZIP value: how many times pricier the upper end is than the lower. */
  valueSpreadRatio: number | null
  bands: ValueBand[]
  topCodedZips: number
  priciest: ZipPick[]
  tax: {
    rateP10: number
    rateMedian: number
    rateP90: number
    annualOnMedianHome: number | null
    /** ZIPs in counties whose survey median tax is capped at $10,000, so their rate is a floor. */
    lowerBoundZips: number
    /** True when most ZIPs are such, so the metro's typical rate is itself a floor. */
    medianIsLowerBound: boolean
    /** ZIPs whose rate is an estimate from published county data rather than the survey. */
    estimatedZips: number
    /** True when most ZIPs are such, so the metro's typical rate is an estimate. */
    medianIsEstimated: boolean
  }
  insurance: { min: number; median: number; max: number }
  /** Ownership against rent at the metro median, with this metro's tax and insurance. */
  ownership: {
    payment: PaymentBreakdown | null
    medianRent: number | null
    gap: number | null
    zipsWithBoth: number
    zipsWhereOwningCostsNoMore: number
    zipsWhereOwningWithinQuarter: number
    /** Property tax and insurance as a share of the full monthly payment on the median home. */
    taxAndInsuranceShare: number | null
  }
}

/** Linear-interpolation percentile of an ascending list. */
export function percentile(sorted: number[], fraction: number): number {
  if (sorted.length === 1) return sorted[0]
  const position = (sorted.length - 1) * fraction
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower)
}

function percentiles(values: number[]): Percentiles | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  return {
    p10: percentile(sorted, 0.1),
    p25: percentile(sorted, 0.25),
    p50: percentile(sorted, 0.5),
    p75: percentile(sorted, 0.75),
    p90: percentile(sorted, 0.9),
  }
}

function costsOf(zip: MetroZip): LocalCosts {
  return {
    propertyTaxRate: zip.propertyTaxRate ?? FALLBACK_LOCAL_COSTS.propertyTaxRate,
    annualInsurance: zip.annualInsurance ?? FALLBACK_LOCAL_COSTS.annualInsurance,
  }
}

type Priced = MetroZip & { medianHomeValue: number }

export function computeMetroInsights(zips: MetroZip[], state: StateCode): MetroInsights {
  const priced = zips.filter((zip): zip is Priced => zip.medianHomeValue !== null)
  const values = percentiles(priced.map((zip) => zip.medianHomeValue))
  const rents = percentiles(zips.flatMap((zip) => (zip.medianRent === null ? [] : [zip.medianRent])))
  const medianValue = values?.p50 ?? null

  const bands = VALUE_BANDS.map(({ label, min, max }): ValueBand => {
    const count = medianValue === null
      ? 0
      : priced.filter((zip) => zip.medianHomeValue >= medianValue * min && zip.medianHomeValue < medianValue * max).length
    return { label, count, share: priced.length ? count / priced.length : 0 }
  })

  const priciest = priced
    .filter((zip) => isReliable(zip.quality, 'value'))
    .sort((a, b) => b.medianHomeValue - a.medianHomeValue || a.zip.localeCompare(b.zip))
    .slice(0, 3)
    .map((zip) => ({ zip: zip.zip, name: zip.name ?? null, value: zip.medianHomeValue, ...(isTopCoded(zip.quality, 'value') ? { topCoded: true } : {}) }))

  const rates = zips.map((zip) => costsOf(zip).propertyTaxRate)
  const rateSpread = percentiles(rates)
  const premiums = zips.map((zip) => costsOf(zip).annualInsurance).sort((a, b) => a - b)
  const typical: LocalCosts = {
    propertyTaxRate: median(rates) ?? FALLBACK_LOCAL_COSTS.propertyTaxRate,
    annualInsurance: median(premiums) ?? FALLBACK_LOCAL_COSTS.annualInsurance,
  }

  const reference = makeMetroInputs(REFERENCE_INCOME, state, typical)
  const payment = medianValue === null ? null : calculateFullMonthlyPayment(medianValue, reference, typical)
  const medianRent = rents?.p50 ?? null

  const both = zips.filter((zip): zip is Priced & { medianRent: number } => zip.medianHomeValue !== null && zip.medianRent !== null && zip.medianRent > 0)
  const ratios = both.map((zip) => calculateFullMonthlyPayment(zip.medianHomeValue, reference, costsOf(zip)).total / zip.medianRent)

  return {
    values,
    rents,
    valueSpreadRatio: values && values.p10 > 0 ? values.p90 / values.p10 : null,
    bands,
    topCodedZips: priced.filter((zip) => isTopCoded(zip.quality, 'value')).length,
    priciest,
    tax: {
      rateP10: rateSpread?.p10 ?? typical.propertyTaxRate,
      rateMedian: typical.propertyTaxRate,
      rateP90: rateSpread?.p90 ?? typical.propertyTaxRate,
      annualOnMedianHome: medianValue === null ? null : (medianValue * typical.propertyTaxRate) / 100,
      lowerBoundZips: zips.filter((zip) => isTaxRateLowerBound(zip.quality)).length,
      medianIsLowerBound: zips.length > 0 && zips.filter((zip) => isTaxRateLowerBound(zip.quality)).length * 2 >= zips.length,
      estimatedZips: zips.filter((zip) => isTaxRateEstimated(zip.quality)).length,
      medianIsEstimated: zips.length > 0 && zips.filter((zip) => isTaxRateEstimated(zip.quality)).length * 2 >= zips.length,
    },
    insurance: { min: premiums[0] ?? typical.annualInsurance, median: typical.annualInsurance, max: premiums[premiums.length - 1] ?? typical.annualInsurance },
    ownership: {
      payment,
      medianRent,
      gap: payment && medianRent !== null ? payment.total - medianRent : null,
      zipsWithBoth: both.length,
      zipsWhereOwningCostsNoMore: ratios.filter((ratio) => ratio <= 1).length,
      zipsWhereOwningWithinQuarter: ratios.filter((ratio) => ratio <= NEAR_RENT_RATIO).length,
      taxAndInsuranceShare: payment ? (payment.tax + payment.insurance) / payment.total : null,
    },
  }
}
