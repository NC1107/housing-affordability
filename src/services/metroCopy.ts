import { formatCurrency } from '../utils/format'
import type { Finding, IncomeSummary, TierSide, ZipPick } from './metro'

export type Tenure = 'buy' | 'rent'

const BROADLY_WITHIN_REACH = 0.5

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
  return tenure === 'buy' ? formatCurrency(pick.value) : `${formatCurrency(pick.value)} a month`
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

export interface FindingCopy {
  title: string
  text: string
}

/** The one computed highlight for a metro, worded for whichever rule selected it. */
export function describeFinding(finding: Finding, metroLabel: string): FindingCopy {
  const income = finding.incomeToBuyMedian
  if (finding.kind === 'rent-vs-buy' && finding.monthlyCostOfMedianHome !== null && finding.medianRent !== null) {
    const gap = finding.monthlyCostOfMedianHome - finding.medianRent
    return {
      title: 'Owning costs far more per month than renting here',
      text: `Owning the median-priced ZIP in the ${metroLabel} costs about ${formatCurrency(finding.monthlyCostOfMedianHome)} a month with 10% down, against a median rent of ${formatCurrency(finding.medianRent)}: a gap of ${formatCurrency(gap)} a month, or ${(finding.ownVersusRent ?? 0).toFixed(1)} times the rent.`,
    }
  }
  if (finding.kind === 'cheapest-zip' && finding.cheapest && finding.medianHomeValue !== null) {
    const needed = finding.cheapest.incomeToBuy
    return {
      title: 'A wide price range inside one metro',
      text: `The lowest-priced ZIP, ${placeLabel(finding.cheapest)}, has a median home value of ${formatCurrency(finding.cheapest.value)}, less than half the ${formatCurrency(finding.medianHomeValue)} median across the metro's ZIPs.${needed ? ` Buying there is comfortably affordable from about ${formatCurrency(needed)} a year.` : ''}`,
    }
  }
  if (income === null) {
    return {
      title: 'The median home is out of reach at any income we tested',
      text: `Even at the highest income we model, the median-priced ZIP in the ${metroLabel} is not comfortably affordable to buy with 10% down.`,
    }
  }
  return {
    title: `About ${formatCurrency(income)} a year to buy the median home`,
    text: `A single filer needs roughly ${formatCurrency(income)} a year to keep the payment on the median-priced ZIP in the ${metroLabel} within 30% of take-home pay, with 10% down.${finding.incomeToRentMedian ? ` The median rent of ${formatCurrency(finding.medianRent ?? 0)} is comfortable from about ${formatCurrency(finding.incomeToRentMedian)} a year.` : ''}`,
  }
}
