import type { ReactNode } from 'react'
import type { HousingStats, Tenure } from '../types'
import type { TierCounts } from '../services/tiers'
import { appreciationLabel, showsAppreciation } from '../utils/hpiNote'
import { formatCurrency, formatNumber } from '../utils/format'
import { formatAttribution } from '../data/attribution'
import InfoTip from './InfoTip'

interface HousingSummaryProps {
  stats: HousingStats | null
  loading?: boolean
  counts: TierCounts | null
  tenure: Tenure
  context?: 'commute' | 'state' | 'nationwide' | 'none'
  stateName?: string
}

interface Card {
  label: string
  value: string
  sub: string | null
  info?: ReactNode
}

/** The area's own numbers. The visitor's budget lives in the summary tiles. */
export default function HousingSummary({ stats, loading, counts, tenure, context = 'none', stateName }: HousingSummaryProps) {
  if (loading) {
    return (
      <div className="grid grid-cols-2 gap-2">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-xl bg-gray-100" />
        ))}
      </div>
    )
  }
  if (!stats) return null

  const total = counts?.total ?? stats.zipCount
  const withData = counts?.withData ?? 0
  const zipCountSubtitles = { commute: 'within your drive time', state: stateName ? `in ${stateName}` : null, nationwide: 'nationwide', none: null }

  const cards: Card[] = [
    { label: 'Median Home Value', value: formatCurrency(stats.medianHomeValue), sub: stats.minHomeValue !== null ? `${formatCurrency(stats.minHomeValue)} - ${formatCurrency(stats.maxHomeValue)}` : null },
    { label: 'Median Rent', value: formatCurrency(stats.medianRent), sub: stats.minRent !== null ? `${formatCurrency(stats.minRent)} - ${formatCurrency(stats.maxRent)}` : null },
    { label: 'ZIP Codes', value: formatNumber(total), sub: zipCountSubtitles[context] },
    {
      label: 'Data Coverage',
      value: `${formatNumber(withData)}/${formatNumber(total)}`,
      sub: `with ${tenure === 'rent' ? 'rent' : 'home value'} data`,
      info: <InfoTip term="data-coverage" />,
    },
  ]

  const appreciationValues = stats.entries
    .filter((e) => showsAppreciation(e.hpiLevel))
    .map((e) => e.appreciation5yr)
    .filter((v): v is number => v != null)
  if (appreciationValues.length > 0) {
    const sorted = [...appreciationValues].sort((a, b) => a - b)
    const mid = Math.floor(sorted.length / 2)
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
    const levels = new Set(stats.entries.filter((e) => showsAppreciation(e.hpiLevel)).map((e) => e.hpiLevel))
    cards.push({
      label: '5-Year Appreciation',
      value: `${median >= 0 ? '+' : ''}${median.toFixed(1)}%`,
      sub: levels.size === 1 && levels.has('county') ? appreciationLabel('county') : 'median across ZIPs',
      info: <InfoTip term="appreciation" />,
    })
  }

  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        {cards.map((card) => (
          <div key={card.label} className="min-w-0 rounded-xl border border-gray-200 bg-gray-50 p-3">
            <div className="flex items-center gap-1 text-xs text-gray-700">
              {card.label}
              {card.info}
            </div>
            <div className="truncate text-lg font-semibold text-gray-900">{card.value}</div>
            {card.sub && <div className="truncate text-xs text-gray-700">{card.sub}</div>}
          </div>
        ))}
      </div>
      {stats.meta?.acsVintage && (
        <div className="mt-2 flex items-center gap-1 text-xs text-gray-700">
          Data sources
          <InfoTip label="About the data sources">{formatAttribution(stats.meta)}</InfoTip>
        </div>
      )}
    </div>
  )
}
