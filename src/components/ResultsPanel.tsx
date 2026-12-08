import type { AffordabilityInputs, HousingStats } from '../types'
import type { TierCounts } from '../services/tiers'
import type { LocalCosts } from '../services/localCosts'
import { formatNumber } from '../utils/format'
import CollapsibleSection from './CollapsibleSection'
import HousingSummary from './HousingSummary'
import ResultsTable, { listingCount, listingNoun, type ResultsListing } from './ResultsTable'

interface ResultsPanelProps {
  title: string
  stats: HousingStats | null
  counts: TierCounts | null
  loading: boolean
  affordability: AffordabilityInputs
  context: 'commute' | 'state' | 'nationwide' | 'none'
  stateName?: string
  local: LocalCosts
  listing: ResultsListing
  showUnaffordableToggle: boolean
  showUnaffordable: boolean
  onShowUnaffordable: (value: boolean) => void
  onExpand: () => void
}

export default function ResultsPanel({
  title,
  stats,
  counts,
  loading,
  affordability,
  context,
  stateName,
  local,
  listing,
  showUnaffordableToggle,
  showUnaffordable,
  onShowUnaffordable,
  onExpand,
}: ResultsPanelProps) {
  const shown = counts ? counts.affordable + counts.stretch : 0
  const total = counts?.total ?? 0
  const count = listingCount(listing)

  return (
    <CollapsibleSection title={title} badge={stats?.zipCount}>
      <HousingSummary stats={stats} counts={counts} loading={loading} affordability={affordability} context={context} stateName={stateName} local={local} />

      {showUnaffordableToggle && (
        <div className="mb-3 mt-3 flex items-center justify-between text-xs">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={showUnaffordable}
              onChange={(e) => onShowUnaffordable(e.target.checked)}
              className="rounded border-gray-300 accent-blue-600"
            />
            <span className="text-gray-700">Show unaffordable ZIPs</span>
          </label>
          <span className="text-gray-500">
            {showUnaffordable ? `All ${formatNumber(total)} ZIPs shown` : `${formatNumber(shown)} shown, ${formatNumber(total - shown)} hidden`}
          </span>
        </div>
      )}

      {count > 0 && (
        <>
          <div className="mb-2 mt-3 flex items-center justify-between">
            <span className="text-xs text-gray-500">{formatNumber(count)} {listingNoun(listing)}</span>
            <button
              type="button"
              onClick={onExpand}
              className="flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900"
            >
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
              </svg>
              Expand View
            </button>
          </div>
          <ResultsTable listing={listing} />
        </>
      )}
    </CollapsibleSection>
  )
}
