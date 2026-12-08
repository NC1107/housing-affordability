import { formatBounded, formatCurrency, formatTaxRate } from '../utils/format'
import type { IncomeSummary, TierSide, ZipPick } from './metro'
import type { MetroInsights } from './metroInsights'

export type Tenure = 'buy' | 'rent'

const BROADLY_WITHIN_REACH = 0.5

/** States where assessment caps make long-time owners pay far less than a new buyer, so rates are raised to a new-buyer figure. */
const NEW_BUYER_STATES: readonly string[] = ['CA', 'FL', 'MI', 'TX']
/** States where a single average premium hides the widest spread between homes. */
const HIGH_VARIANCE_INSURANCE_STATES: readonly string[] = ['FL', 'LA', 'TX', 'CA']

export function formatShare(count: number, total: number): string {
  if (total === 0) return '0%'
  const percent = (count / total) * 100
  if (count > 0 && percent < 1) return '<1%'
  if (count < total && percent > 99) return '>99%'
  return `${Math.round(percent)}%`
}

export function placeLabel(pick: ZipPick): string {
  return pick.name ? `${pick.name} ${pick.zip}` : pick.zip
}

function be(count: number): string {
  return count === 1 ? 'is' : 'are'
}

function valueLabel(pick: ZipPick, tenure: Tenure): string {
  const value = formatBounded(pick.value, pick.topCoded === true)
  return tenure === 'buy' ? value : `${value} a month`
}

function countChange(current: number, previous: number, noun: string): string {
  const diff = current - previous
  if (diff === 0) return ''
  const amount = Math.abs(diff)
  return ` That is ${amount} ${amount === 1 ? 'ZIP' : 'ZIPs'} ${diff > 0 ? 'more' : 'fewer'} ${noun}`
}

/** Sentence for the lowest-priced ZIP, stated once per metro rather than in every income section. */
export function describeLowest(buy: ZipPick | null, rent: ZipPick | null): string {
  const parts = []
  if (buy) parts.push(`the lowest-priced ZIP to buy is ${placeLabel(buy)} at ${valueLabel(buy, 'buy')}`)
  if (rent) parts.push(`the lowest rent is in ${placeLabel(rent)} at ${valueLabel(rent, 'rent')}`)
  if (parts.length === 0) return ''
  const sentence = parts.join(' and ')
  return `${sentence[0].toUpperCase()}${sentence.slice(1)}.`
}

export interface PreviousIncome {
  income: number
  side: TierSide
}

/**
 * One sentence about how many ZIPs fall in each tier, phrased by the data.
 * When a lower income is given, it ends with what changes compared with that income.
 */
export function describeTierSide(side: TierSide, income: number, tenure: Tenure, previous?: PreviousIncome): string {
  const verb = tenure === 'buy' ? 'buy' : 'rent'
  const incomeLabel = formatCurrency(income)
  const { total, affordable, stretch, outOfReach } = side
  if (total === 0 || !side.cheapest) return `There is no ${tenure === 'buy' ? 'home value' : 'rent'} data for this metro.`

  const change = previous && previous.side.total === total
    ? countChange(affordable, previous.side.affordable, `comfortably affordable than at ${formatCurrency(previous.income)}.`)
    : ''
  if (affordable === 0 && stretch === 0) {
    return `At ${incomeLabel}, none of the ${total} ZIPs is affordable or even a stretch to ${verb}.`
  }
  if (affordable === 0) {
    const first = side.stretchPicks[0]
    const starting = first ? `, starting at ${placeLabel(first)} at ${valueLabel(first, tenure)}` : ''
    return `At ${incomeLabel}, no ZIP is comfortably affordable to ${verb}, but ${stretch} of ${total} (${formatShare(stretch, total)}) ${be(stretch)} a stretch${starting}.`
  }
  if (affordable === total) {
    return `At ${incomeLabel}, all ${total} ZIPs are comfortably affordable to ${verb}.${change}`
  }
  if (affordable / total >= BROADLY_WITHIN_REACH) {
    return `At ${incomeLabel}, ${tenure === 'buy' ? 'buying' : 'renting'} is broadly within reach: ${affordable} of ${total} ZIPs (${formatShare(affordable, total)}) ${be(affordable)} comfortably affordable and ${stretch} more ${be(stretch)} a stretch, leaving ${outOfReach} out of reach.${change}`
  }
  return `At ${incomeLabel}, ${affordable} of ${total} ZIPs (${formatShare(affordable, total)}) ${be(affordable)} comfortably affordable to ${verb}, ${stretch} more ${be(stretch)} a stretch and ${outOfReach} ${be(outOfReach)} out of reach.${change}`
}

export function describeIncome(summary: IncomeSummary, previous?: IncomeSummary): { buy: string; rent: string } {
  return {
    buy: describeTierSide(summary.buy, summary.income, 'buy', previous && { income: previous.income, side: previous.buy }),
    rent: describeTierSide(summary.rent, summary.income, 'rent', previous && { income: previous.income, side: previous.rent }),
  }
}

/** One sentence setting the joint filing counts against the single ones at the same household income. */
export function describeMarried(single: IncomeSummary, married: IncomeSummary): string {
  const part = (verb: string, from: TierSide, to: TierSide) => `${to.affordable} of ${to.total} ZIPs to ${verb} (${from.affordable} for a single filer)`
  if (married.buy.total === 0 && married.rent.total === 0) return ''
  return `Married filing jointly at the same ${formatCurrency(single.income)} household income, ${part('buy', single.buy, married.buy)} and ${part('rent', single.rent, married.rent)} are comfortably affordable.`
}

const moneyList = (picks: ZipPick[]) => picks.map((pick) => `${placeLabel(pick)} (${formatBounded(pick.value, pick.topCoded === true)})`).join(', ')

/** How widely ZIP prices spread inside one metro, from the percentile and band figures. */
export function describeSpread(label: string, zipCount: number, insights: MetroInsights): string {
  const { values, valueSpreadRatio, bands, priciest, topCodedZips } = insights
  if (!values || valueSpreadRatio === null) return `There is not enough home value data to describe the spread of prices in the ${label}.`
  const near = bands.find((band) => band.label === '90% to 110%')
  const low = bands[0]
  const high = bands[bands.length - 1]
  const parts = [
    `Across ${zipCount} ZIPs, the 10th percentile home value is ${formatCurrency(values.p10)} and the 90th is ${formatCurrency(values.p90)}, so the upper end costs ${valueSpreadRatio.toFixed(1)} times the lower end.`,
    `The middle half of ZIPs sit between ${formatCurrency(values.p25)} and ${formatCurrency(values.p75)}.`,
  ]
  if (near && low && high) {
    parts.push(`${near.count} ZIPs (${formatShare(near.count, bands.reduce((sum, band) => sum + band.count, 0))}) are within 10% of the ${formatCurrency(values.p50)} median, ${low.count} are under 60% of it and ${high.count} are above 250%.`)
  }
  if (priciest.length) parts.push(`The priciest reliable ZIPs are ${moneyList(priciest)}.`)
  if (topCodedZips > 0) {
    parts.push(`${topCodedZips} ${topCodedZips === 1 ? 'ZIP is' : 'ZIPs are'} reported by the survey only as ${formatCurrency(2_000_000)} or more, so the top of the range is understated.`)
  }
  return parts.join(' ')
}

/** Owning against renting the median home, then ZIP by ZIP. */
export function describeOwnership(label: string, insights: MetroInsights, downPct: number): string {
  const { payment, medianRent, gap, zipsWithBoth, zipsWhereOwningCostsNoMore, zipsWhereOwningWithinQuarter } = insights.ownership
  if (!payment || medianRent === null || gap === null) return `There is not enough rent and value data to compare owning with renting in the ${label}.`
  const ratio = payment.total / medianRent
  const direction = gap >= 0
    ? `${formatCurrency(gap)} a month more than the median rent of ${formatCurrency(medianRent)}, or ${ratio.toFixed(1)} times it`
    : `${formatCurrency(-gap)} a month less than the median rent of ${formatCurrency(medianRent)}, or ${Math.round(ratio * 100)}% of it`
  const pmi = payment.pmi > 0 ? `, ${formatCurrency(Math.round(payment.pmi))} mortgage insurance` : ''
  const zipLine = zipsWhereOwningCostsNoMore === 0
    ? `Owning costs more than renting in every one of the ${zipsWithBoth} ZIPs with both figures, and comes within 25% of the rent in ${zipsWhereOwningWithinQuarter}.`
    : `Owning costs no more than renting in ${zipsWhereOwningCostsNoMore} of ${zipsWithBoth} ZIPs (${formatShare(zipsWhereOwningCostsNoMore, zipsWithBoth)}), and comes within 25% of the rent in ${zipsWhereOwningWithinQuarter}.`
  return `Owning the median home at ${downPct}% down costs about ${formatCurrency(Math.round(payment.total))} a month: ${formatCurrency(Math.round(payment.principal))} principal and interest, ${formatCurrency(Math.round(payment.tax))} property tax, ${formatCurrency(Math.round(payment.insurance))} insurance${pmi}. That is ${direction}. ${zipLine} Rents are gross rents that include utilities, while the cost to own leaves out utilities and upkeep, so the comparison flatters owning.`
}

/** The local tax and insurance figures behind every payment on the page, set against the national ones. */
export function describeLocalCosts(
  label: string,
  insights: MetroInsights,
  national: { taxRate: number; insurance: number } | null,
  stateInsurance: Array<{ state: string; premium: number }>,
  context: { insuranceYear: number | null; states: readonly string[] } = { insuranceYear: null, states: [] },
): string {
  const { tax, insurance, ownership } = insights
  const year = context.insuranceYear ? ` (the ${context.insuranceYear} NAIC state average)` : ''
  const rate = (value: number) => formatTaxRate(value, tax.medianIsLowerBound, tax.medianIsEstimated)
  const parts = [
    `ZIPs in the ${label} use a county effective property tax rate of ${rate(tax.rateMedian)} at the median, ranging from ${tax.rateP10.toFixed(2)}% at the 10th percentile to ${tax.rateP90.toFixed(2)}% at the 90th.`,
  ]
  if (tax.lowerBoundZips > 0) {
    parts.push(`${tax.lowerBoundZips} ${tax.lowerBoundZips === 1 ? 'ZIP is' : 'ZIPs are'} in counties where the survey reports median property tax only as $10,000 or more, so their rates are floors and real bills are likely higher.`)
  }
  if (tax.estimatedZips > 0) {
    parts.push(`${tax.estimatedZips} ${tax.estimatedZips === 1 ? 'ZIP is' : 'ZIPs are'} in counties where the survey reports median property tax only as $10,000 or more, so their rates are estimated from published county tax data.`)
  }
  const reassessing = context.states.filter((code) => NEW_BUYER_STATES.includes(code))
  if (reassessing.length > 0) {
    parts.push(`${reassessing.join(' and ')} reassess a home when it sells, so these rates are raised to what a new buyer pays rather than what long-time owners pay.`)
  }
  if (tax.annualOnMedianHome !== null) parts.push(`On the median home that is about ${formatCurrency(Math.round(tax.annualOnMedianHome))} a year.`)
  if (national) {
    const taxDiff = ((tax.rateMedian - national.taxRate) / national.taxRate) * 100
    const insDiff = ((insurance.median - national.insurance) / national.insurance) * 100
    const relative = (diff: number) => (Math.abs(diff) < 1 ? 'in line with' : `${Math.round(Math.abs(diff))}% ${diff > 0 ? 'above' : 'below'}`)
    parts.push(`That rate is ${relative(taxDiff)} the ${national.taxRate.toFixed(2)}% national figure.`)
    parts.push(`Homeowners insurance is assumed at ${formatCurrency(insurance.median)} a year${year}, ${relative(insDiff)} the ${formatCurrency(national.insurance)} national average.`)
  } else {
    parts.push(`Homeowners insurance is assumed at ${formatCurrency(insurance.median)} a year${year}.`)
  }
  parts.push(`That is a statewide average from before recent premium increases, and it does not adjust for the value of the home.`)
  const volatile = context.states.filter((code) => HIGH_VARIANCE_INSURANCE_STATES.includes(code))
  if (volatile.length > 0) {
    parts.push(`Premiums in ${volatile.join(' and ')} vary far more from home to home than elsewhere, so get a quote before relying on this figure.`)
  }
  if (stateInsurance.length > 1) {
    parts.push(`The metro spans ${stateInsurance.length} states with different premiums: ${stateInsurance.map((entry) => `${entry.state} ${formatCurrency(entry.premium)}`).join(', ')}.`)
  }
  if (ownership.taxAndInsuranceShare !== null) {
    parts.push(`Together tax and insurance are ${Math.round(ownership.taxAndInsuranceShare * 100)}% of the monthly payment on the median home.`)
  }
  return parts.join(' ')
}

/** The ownership table row for property tax; a bounded rate carries its own wording, so it must not follow "at". */
export function propertyTaxLabel(rate: number, lowerBound: boolean, estimated = false): string {
  return lowerBound ? `Property tax, ${formatTaxRate(rate, true)}` : `Property tax at ${formatTaxRate(rate, false, estimated)}`
}

/** Why the counts on a metro page differ: a ZIP can have a home value, a rent or both. */
export function describeCoverage(counts: { zipCount: number; buyZipCount: number; rentZipCount: number }): string {
  const { zipCount, buyZipCount, rentZipCount } = counts
  if (buyZipCount === zipCount && rentZipCount === zipCount) return `All ${zipCount} ZIPs have both a home value and a rent.`
  return `${zipCount} ZIPs have housing data: ${buyZipCount} with a home value and ${rentZipCount} with a rent. Buying tables count the ${buyZipCount}, renting tables the ${rentZipCount}.`
}
