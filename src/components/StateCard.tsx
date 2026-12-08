import type { Tenure } from '../types'
import type { TierCounts } from '../services/tiers'
import { formatNumber } from '../utils/format'

interface StateCardProps {
  name: string
  counts: TierCounts | null
  tenure: Tenure
  loadingBoundaries: boolean
  boundaryError: string | null
  onBack: () => void
}

export default function StateCard({ name, counts, tenure, loadingBoundaries, boundaryError, onBack }: StateCardProps) {
  const dataKind = tenure === 'rent' ? 'rent' : 'home value'
  return (
    <div className="space-y-1.5 rounded-lg border border-blue-200 bg-blue-50 p-3" data-testid="state-card">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold text-gray-900">{name}</div>
        <button type="button" onClick={onBack} className="text-xs font-medium text-blue-700 hover:text-blue-900">
          &larr; All states
        </button>
      </div>
      {counts && counts.withData > 0 && (
        <div className="text-xs text-gray-600">
          {formatNumber(counts.affordable)} affordable + {formatNumber(counts.stretch)} stretch of {formatNumber(counts.withData)} ZIPs with {dataKind} data
          {counts.total > counts.withData && ` (${formatNumber(counts.total)} ZIPs in all)`}
        </div>
      )}
      <div className="text-xs text-gray-500">ZIPs without data are marked as no data on the map.</div>
      {loadingBoundaries && <div className="text-xs italic text-gray-500">Loading ZIP boundaries...</div>}
      {boundaryError && <div className="text-xs italic text-amber-800">{boundaryError}</div>}
    </div>
  )
}
