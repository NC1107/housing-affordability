import type { HousingStats, AffordabilityInputs } from '../types'
import { calculateComfortablePrice, getEffectiveMaxPrice } from '../services/mortgage'
import { getHousingBudget } from '../services/budget'
import type { TierCounts } from '../services/tiers'
import { appreciationLabel, showsAppreciation } from '../utils/hpiNote'
import type { LocalCosts } from '../services/localCosts'
import { describeDti } from '../services/defaults'
import { formatCurrency } from '../utils/format'
import { formatAttribution } from '../data/attribution'

interface HousingSummaryProps {
  stats: HousingStats | null
  loading?: boolean
  affordability?: AffordabilityInputs
  counts: TierCounts | null
  context?: 'commute' | 'state' | 'nationwide' | 'none'
  stateName?: string
  /** Tax and insurance for the area in view, used for the price limits. */
  local?: LocalCosts
}

export default function HousingSummary({
  stats,
  loading,
  affordability,
  counts,
  context = 'none',
  stateName,
  local,
}: HousingSummaryProps) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="bg-gray-100 rounded-lg p-3 animate-pulse h-20" />
        ))}
      </div>
    )
  }

  if (!stats) return null

  const hasIncome = affordability?.annualIncome != null && affordability.annualIncome > 0
  const isRent = affordability?.tenure === 'rent'
  const budget = hasIncome && affordability ? getHousingBudget(affordability) : null

  const total = counts?.total ?? stats.zipCount
  const withData = counts?.withData ?? 0
  const tierCounts = counts ?? { affordable: 0, stretch: 0 }

  const zipCountSubtitles: Record<NonNullable<HousingSummaryProps['context']>, string | null> = {
    commute: 'within your drive time',
    state: stateName ? `in ${stateName}` : null,
    nationwide: 'nationwide',
    none: null,
  }

  const cards: Array<{ label: string; value: string; sub: string | null; highlight?: string }> = [
    { label: 'Median Home Value', value: formatCurrency(stats.medianHomeValue), sub: stats.minHomeValue !== null ? `${formatCurrency(stats.minHomeValue)} – ${formatCurrency(stats.maxHomeValue)}` : null },
    { label: 'Median Rent', value: formatCurrency(stats.medianRent), sub: stats.minRent !== null ? `${formatCurrency(stats.minRent)} – ${formatCurrency(stats.maxRent)}` : null },
    { label: 'ZIP Codes', value: total.toString(), sub: zipCountSubtitles[context] },
    { label: 'Data Coverage', value: `${withData}/${total}`, sub: `ZIPs with ${isRent ? 'rent' : 'home value'} data` },
  ]

  if (affordability && budget) {
    if (isRent) {
      cards.push({
        label: 'Comfortable Rent',
        value: `${formatCurrency(budget.comfortableMonthly)}/mo`,
        sub: `${affordability.comfortPct}% of take-home pay`,
        highlight: 'border-blue-300 bg-blue-50',
      })
      cards.push({
        label: `Lender max (${describeDti(affordability)})`,
        value: `${formatCurrency(budget.lenderMaxMonthly)}/mo`,
        sub: `${describeDti(affordability)} on gross`,
        highlight: 'border-blue-300 bg-blue-50',
      })
    } else {
      cards.push({
        label: 'Comfortable Price',
        value: formatCurrency(calculateComfortablePrice(affordability, local)),
        sub: `${affordability.comfortPct}% of take-home pay`,
        highlight: 'border-blue-300 bg-blue-50',
      })
      cards.push({
        label: `Lender max (${describeDti(affordability)})`,
        value: formatCurrency(getEffectiveMaxPrice(affordability, local)),
        sub: affordability.cashForDownPayment === null ? 'price a lender would approve' : 'limited by your cash if lower',
        highlight: 'border-blue-300 bg-blue-50',
      })
    }
    cards.push({
      label: 'Affordable ZIPs',
      value: `${tierCounts.affordable}/${withData}`,
      sub: `${tierCounts.stretch} more are a stretch`,
      highlight: tierCounts.affordable > 0 ? 'border-green-300 bg-green-50' : 'border-red-300 bg-red-50',
    })
  }

  // The 5-year change is only shown for ZIPs whose price trend is local, not metro or statewide
  const appreciationValues = stats.entries
    .filter((e) => showsAppreciation(e.hpiLevel))
    .map((e) => e.appreciation5yr)
    .filter((v): v is number => v != null)
  if (appreciationValues.length > 0) {
    const sortedApp = [...appreciationValues].sort((a, b) => a - b)
    const midApp = Math.floor(sortedApp.length / 2)
    const medianApp = sortedApp.length % 2
      ? sortedApp[midApp]
      : (sortedApp[midApp - 1] + sortedApp[midApp]) / 2
    const isPositive = medianApp >= 0
    const levels = new Set(stats.entries.filter((e) => showsAppreciation(e.hpiLevel)).map((e) => e.hpiLevel))
    cards.push({
      label: '5-Year Appreciation',
      value: `${isPositive ? '+' : ''}${medianApp.toFixed(1)}%`,
      sub: levels.size === 1 && levels.has('county') ? appreciationLabel('county') : 'median across ZIPs',
      highlight: isPositive ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50',
    })
  }

  const meta = stats.meta

  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        {cards.map((card) => (
          <div
            key={card.label}
            className={`border rounded-lg p-3 min-w-0 ${card.highlight || 'bg-gray-50 border-gray-200'}`}
          >
            <div className="text-xs text-gray-500 mb-1">{card.label}</div>
            <div className="text-lg font-semibold text-gray-900 truncate">{card.value}</div>
            {card.sub && <div className="text-xs text-gray-500 mt-0.5 truncate">{card.sub}</div>}
          </div>
        ))}
      </div>
      {meta?.acsVintage && (
        <div className="text-xs text-gray-500 mt-2">
          {formatAttribution(meta)}
        </div>
      )}
    </div>
  )
}
