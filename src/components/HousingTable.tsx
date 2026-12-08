import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { AffordabilityTier, HousingDataEntry } from '../types'
import { hpiNote } from '../utils/hpiNote'
import { formatCurrency } from '../utils/format'

interface HousingTableProps {
  entries: HousingDataEntry[]
  tierByZip: ReadonlyMap<string, AffordabilityTier>
  onZipClick?: (lat: number, lon: number, zip: string) => void
  highlightedZip?: string | null
  commuteTimes?: Record<string, number> | null
  heightClass?: string
}

type SortKey = 'zip' | 'medianHomeValue' | 'medianRent' | 'medianHouseholdIncome' | 'driveMinutes'
type SortDir = 'asc' | 'desc'

const PAGE_SIZE = 100

const tierBgClass: Record<AffordabilityTier, string> = {
  affordable: 'bg-green-50',
  stretch: 'bg-amber-50',
  unaffordable: 'bg-red-50',
  unknown: '',
}

const tierLabel: Record<AffordabilityTier, string> = {
  affordable: 'Within budget',
  stretch: 'Stretch',
  unaffordable: 'Over budget',
  unknown: 'No data',
}

const dash = (value: number | null | undefined) => formatCurrency(value ?? null, '-')

interface RowProps {
  entry: HousingDataEntry
  tier: AffordabilityTier
  isHighlighted: boolean
  driveMinutes: number | undefined
  showDrive: boolean
  showIncome: boolean
  onZipClick?: (lat: number, lon: number, zip: string) => void
}

const Row = memo(function Row({ entry, tier, isHighlighted, driveMinutes, showDrive, showIncome, onZipClick }: RowProps) {
  const rowRef = useRef<HTMLTableRowElement>(null)

  useEffect(() => {
    if (isHighlighted) rowRef.current?.scrollIntoView({ block: 'nearest' })
  }, [isHighlighted])

  const select = () => onZipClick?.(entry.lat, entry.lon, entry.zip)

  return (
    <tr
      ref={rowRef}
      tabIndex={onZipClick ? 0 : undefined}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          select()
        }
      }}
      onClick={select}
      title={tierLabel[tier]}
      className={`${tierBgClass[tier]} hover:brightness-95 ${onZipClick ? 'cursor-pointer' : ''} ${isHighlighted ? 'ring-2 ring-blue-400 ring-inset' : ''} focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600`}
    >
      <td className="px-2 py-1.5 align-top">
        <span className="font-mono text-gray-800">{entry.zip}</span>
        {entry.name && <span className="block max-w-[9.5rem] truncate text-xs text-gray-500">{entry.name}</span>}
      </td>
      <td className="px-2 py-1.5 text-right align-top text-gray-700" title={hpiNote(entry.hpiLevel) ?? undefined}>
        {dash(entry.medianHomeValue)}
      </td>
      <td className="px-2 py-1.5 text-right align-top text-gray-700">{dash(entry.medianRent)}</td>
      {showDrive && (
        <td className="whitespace-nowrap px-2 py-1.5 text-right align-top text-gray-700">
          {driveMinutes === undefined ? '-' : driveMinutes === 0 ? 'Work' : `${driveMinutes} min`}
        </td>
      )}
      {showIncome && <td className="hidden px-2 py-1.5 text-right align-top text-gray-700 md:table-cell">{dash(entry.medianHouseholdIncome)}</td>}
    </tr>
  )
})

export default function HousingTable({ entries, tierByZip, onZipClick, highlightedZip, commuteTimes, heightClass = 'max-h-72' }: HousingTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>('medianHomeValue')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [limit, setLimit] = useState(PAGE_SIZE)

  const hasIncomeData = useMemo(() => entries.some((e) => e.medianHouseholdIncome != null), [entries])

  const sorted = useMemo(() => {
    const valueOf = (e: HousingDataEntry) =>
      sortKey === 'driveMinutes' ? commuteTimes?.[e.zip] ?? null : e[sortKey] ?? null
    return [...entries].sort((a, b) => {
      const aVal = valueOf(a)
      const bVal = valueOf(b)
      if (aVal === null && bVal === null) return 0
      if (aVal === null) return 1
      if (bVal === null) return -1
      const cmp = aVal < bVal ? -1 : aVal > bVal ? 1 : 0
      return sortDir === 'asc' ? cmp : -cmp
    })
  }, [entries, sortKey, sortDir, commuteTimes])

  useEffect(() => setLimit(PAGE_SIZE), [entries, sortKey, sortDir])

  const highlightedIndex = highlightedZip ? sorted.findIndex((e) => e.zip === highlightedZip) : -1
  const visibleCount = Math.max(limit, highlightedIndex + 1)
  const visible = sorted.slice(0, visibleCount)

  if (!entries.length) return null

  function handleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const header = (key: SortKey, label: string, className: string, title?: string) => (
    <th
      scope="col"
      aria-sort={sortKey === key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
      title={title}
      className={`px-2 py-2 font-medium text-gray-600 ${className}`}
    >
      <button
        type="button"
        onClick={() => handleSort(key)}
        className="whitespace-nowrap hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        {label}
        {sortKey === key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}
      </button>
    </th>
  )

  return (
    <div>
      <div className={`overflow-auto ${heightClass} rounded-lg border border-gray-200`}>
        <table className="w-full text-sm" aria-label="Housing data by ZIP code">
          <thead className="sticky top-0 bg-gray-50 shadow-[0_1px_0_#e5e7eb]">
            <tr>
              {header('zip', 'ZIP', 'text-left')}
              {header('medianHomeValue', 'Value', 'text-right', 'Median home value')}
              {header('medianRent', 'Rent', 'text-right', 'Median monthly rent')}
              {commuteTimes && header('driveMinutes', 'Drive', 'text-right', 'Typical off-peak drive time from OpenStreetMap routing')}
              {hasIncomeData && header('medianHouseholdIncome', 'Income', 'hidden text-right md:table-cell', 'Median household income')}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {visible.map((entry) => (
              <Row
                key={entry.zip}
                entry={entry}
                tier={tierByZip.get(entry.zip) ?? 'unknown'}
                isHighlighted={entry.zip === highlightedZip}
                driveMinutes={commuteTimes?.[entry.zip]}
                showDrive={!!commuteTimes}
                showIncome={hasIncomeData}
                onZipClick={onZipClick}
              />
            ))}
          </tbody>
        </table>
      </div>
      {visibleCount < sorted.length && (
        <button
          type="button"
          onClick={() => setLimit(visibleCount + PAGE_SIZE)}
          className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          Show {Math.min(PAGE_SIZE, sorted.length - visibleCount)} more ({visibleCount} of {sorted.length})
        </button>
      )}
    </div>
  )
}
