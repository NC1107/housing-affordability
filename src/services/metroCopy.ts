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

/** One sentence about how many ZIPs fall in each tier; phrasing follows the data. */
export function describeTierSide(side: TierSide, income: number, tenure: Tenure): string {
  const verb = tenure === 'buy' ? 'buy' : 'rent'
  const incomeLabel = formatCurrency(income)
  const { total, affordable, stretch, outOfReach, cheapest } = side
  if (total === 0 || !cheapest) return `There is no ${tenure === 'buy' ? 'home value' : 'rent'} data for this metro.`

  const lowest = `${placeLabel(cheapest)} at ${valueLabel(cheapest, tenure)}`
  if (affordable === 0 && stretch === 0) {
    return `At ${incomeLabel}, none of the ${total} ZIPs is affordable or even a stretch to ${verb}; the lowest is ${lowest}.`
  }
  if (affordable === 0) {
    const first = side.stretchPicks[0]
    return `At ${incomeLabel}, no ZIP is comfortably affordable to ${verb}, but ${stretch} of ${total} (${formatShare(stretch, total)}) ${be(stretch)} a stretch, starting at ${placeLabel(first)} at ${valueLabel(first, tenure)}.`
  }
  if (affordable === total) {
    return `At ${incomeLabel}, all ${total} ZIPs are comfortably affordable to ${verb}; the lowest is ${lowest}.`
  }
  if (affordable / total >= BROADLY_WITHIN_REACH) {
    return `At ${incomeLabel}, ${tenure === 'buy' ? 'buying' : 'renting'} is broadly within reach: ${affordable} of ${total} ZIPs (${formatShare(affordable, total)}) ${be(affordable)} comfortably affordable and ${stretch} more ${be(stretch)} a stretch, leaving ${outOfReach} out of reach.`
  }
  return `At ${incomeLabel}, ${affordable} of ${total} ZIPs (${formatShare(affordable, total)}) ${be(affordable)} comfortably affordable to ${verb}, ${stretch} more ${be(stretch)} a stretch and ${outOfReach} ${be(outOfReach)} out of reach; the lowest is ${lowest}.`
}

export function describeIncome(summary: IncomeSummary): { buy: string; rent: string } {
  return {
    buy: describeTierSide(summary.buy, summary.income, 'buy'),
    rent: describeTierSide(summary.rent, summary.income, 'rent'),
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
