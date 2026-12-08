import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { AffordabilityTier, HousingDataEntry, Tenure } from '../../types'
import { isLowConfidence, isTopCoded } from '../../shared/dataContract'
import { formatBounded } from '../../utils/format'
import { formatDrive } from '../../services/rushHour'
import TierBadge from '../TierBadge'

type SortKey = 'price' | 'rent' | 'zip' | 'drive'

const PAGE_SIZE = 100

interface ZipListProps {
  entries: HousingDataEntry[]
  tierByZip: ReadonlyMap<string, AffordabilityTier>
  /** Without an income there are no tiers to show. */
  hasIncome: boolean
  tenure: Tenure
  onZipClick: (lat: number, lon: number, zip: string) => void
  highlightedZip: string | null
  commuteTimes: Record<string, number> | null
  rushHour: boolean
  pinnedZip: string | null
}

interface RowProps {
  entry: HousingDataEntry
  tier: AffordabilityTier
  hasIncome: boolean
  tenure: Tenure
  highlighted: boolean
  pinned: boolean
  drive: number | undefined
  rushHour: boolean
  onZipClick: ZipListProps['onZipClick']
}

const Row = memo(function Row({ entry, tier, hasIncome, tenure, highlighted, pinned, drive, rushHour, onZipClick }: RowProps) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (highlighted) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [highlighted])

  const rentFirst = tenure === 'rent'
  const value = formatBounded(entry.medianHomeValue, isTopCoded(entry.quality, 'value'), 'No value data')
  const rent = entry.medianRent === null ? 'No rent data' : `${formatBounded(entry.medianRent, isTopCoded(entry.quality, 'rent'))}/mo`
  const lowConfidence = isLowConfidence(entry.quality)

  return (
    <li>
      <button
        ref={ref}
        type="button"
        data-zip-row={entry.zip}
        aria-current={highlighted ? 'true' : undefined}
        onClick={() => onZipClick(entry.lat, entry.lon, entry.zip)}
        className={`flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left hover:bg-gray-50 focus-visible:-outline-offset-2 pointer-coarse:min-h-14 ${highlighted ? 'bg-blue-50' : ''}`}
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="font-mono text-sm font-semibold text-gray-900">{entry.zip}</span>
            {pinned && <span className="rounded bg-blue-100 px-1.5 py-0.5 text-xs font-medium text-blue-800">Your ZIP</span>}
            <span className="min-w-0 truncate text-xs text-gray-600">{entry.name}</span>
          </span>
          <span className="mt-0.5 flex items-center gap-2 text-xs text-gray-700">
            {hasIncome ? <TierBadge tier={tier} lowConfidence={lowConfidence} /> : lowConfidence && <span className="text-gray-600">Low confidence</span>}
          </span>
        </span>
        <span className="shrink-0 text-right text-sm tabular-nums text-gray-900">
          <span className="block font-semibold">{rentFirst ? rent : value}</span>
          <span className="block text-xs text-gray-600">
            {drive !== undefined ? formatDrive(drive, rushHour) : rentFirst ? '' : rent}
          </span>
        </span>
      </button>
    </li>
  )
})

export default function ZipList({ entries, tierByZip, hasIncome, tenure, onZipClick, highlightedZip, commuteTimes, rushHour, pinnedZip }: ZipListProps) {
  const [sortKey, setSortKey] = useState<SortKey>(tenure === 'rent' ? 'rent' : 'price')
  const [limit, setLimit] = useState(PAGE_SIZE)

  useEffect(() => setSortKey((key) => (key === 'price' || key === 'rent' ? (tenure === 'rent' ? 'rent' : 'price') : key)), [tenure])
  useEffect(() => setLimit(PAGE_SIZE), [entries, sortKey])

  const ranksByValue = sortKey === 'price' || sortKey === 'rent'
  const sorted = useMemo(() => {
    const valueOf = (e: HousingDataEntry): number | string | null =>
      sortKey === 'drive' ? commuteTimes?.[e.zip] ?? null : sortKey === 'zip' ? e.zip : sortKey === 'rent' ? e.medianRent : e.medianHomeValue
    // A cheapest-first list must not lead with ZIPs whose survey figures are too uncertain, so they sort last but stay visible and flagged.
    const uncertain = (e: HousingDataEntry) => isLowConfidence(e.quality)
    return [...entries].sort((a, b) => {
      if ((a.zip === pinnedZip) !== (b.zip === pinnedZip)) return a.zip === pinnedZip ? -1 : 1
      if (ranksByValue && uncertain(a) !== uncertain(b)) return uncertain(a) ? 1 : -1
      const av = valueOf(a)
      const bv = valueOf(b)
      if (av === null && bv === null) return 0
      if (av === null) return 1
      if (bv === null) return -1
      return av < bv ? -1 : av > bv ? 1 : 0
    })
  }, [entries, sortKey, ranksByValue, commuteTimes, pinnedZip])

  const hasThin = useMemo(() => entries.some((e) => isLowConfidence(e.quality)), [entries])
  const highlightedIndex = highlightedZip ? sorted.findIndex((e) => e.zip === highlightedZip) : -1
  const visibleCount = Math.max(limit, highlightedIndex + 1)

  if (!entries.length) return null

  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <label htmlFor="zip-sort" className="text-xs font-medium text-gray-700">Sort by</label>
        <select
          id="zip-sort"
          value={sortKey}
          onChange={(e) => setSortKey(e.target.value as SortKey)}
          className="ctl rounded-lg border border-edge bg-white px-2 text-sm text-gray-900"
        >
          <option value="price">Lowest home value</option>
          <option value="rent">Lowest rent</option>
          {commuteTimes && <option value="drive">{rushHour ? 'Shortest rush hour drive' : 'Shortest drive'}</option>}
          <option value="zip">ZIP code</option>
        </select>
      </div>
      {ranksByValue && hasThin && (
        <p className="mb-2 text-xs text-gray-700" data-testid="sort-thin-note">ZIPs with low confidence list last, flagged.</p>
      )}
      <ul aria-label="ZIP codes" className="divide-y divide-gray-100 rounded-xl border border-gray-200">
        {sorted.slice(0, visibleCount).map((entry) => (
          <Row
            key={entry.zip}
            entry={entry}
            tier={tierByZip.get(entry.zip) ?? 'unknown'}
            hasIncome={hasIncome}
            tenure={tenure}
            highlighted={entry.zip === highlightedZip}
            pinned={entry.zip === pinnedZip}
            drive={commuteTimes?.[entry.zip]}
            rushHour={rushHour}
            onZipClick={onZipClick}
          />
        ))}
      </ul>
      {visibleCount < sorted.length && (
        <button
          type="button"
          onClick={() => setLimit(visibleCount + PAGE_SIZE)}
          className="ctl mt-2 w-full rounded-lg border border-edge bg-white px-3 text-sm font-medium text-gray-800 hover:bg-gray-50"
        >
          Show {Math.min(PAGE_SIZE, sorted.length - visibleCount)} more ({visibleCount} of {sorted.length})
        </button>
      )}
    </div>
  )
}
