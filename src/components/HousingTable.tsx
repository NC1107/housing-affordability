import { useState, useEffect, useRef, useMemo } from 'react'
import type { HousingDataEntry, AffordabilityInputs, AffordabilityTier } from '../types'
import { getEntryTier } from '../services/mortgage'
import { hpiNote } from '../utils/hpiNote'
import { formatCurrency as _formatCurrency } from '../utils/format'

interface HousingTableProps {
  entries: HousingDataEntry[]
  affordability?: AffordabilityInputs
  onZipClick?: (lat: number, lon: number, zip: string) => void
  highlightedZip?: string | null
  commuteTimes?: Record<string, number> | null
}

const tierBgClass: Record<AffordabilityTier, string> = {
  affordable: 'bg-green-50',
  stretch: 'bg-amber-50',
  unaffordable: 'bg-red-50',
  unknown: '',
}

type SortKey = 'zip' | 'medianHomeValue' | 'medianRent' | 'medianHouseholdIncome' | 'driveMinutes'
type SortDir = 'asc' | 'desc'

function formatCurrency(value: number | null): string {
  return _formatCurrency(value, '-')
}

export default function HousingTable({ entries, affordability, onZipClick, highlightedZip, commuteTimes }: HousingTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>('medianHomeValue')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const highlightedRowRef = useRef<HTMLTableRowElement>(null)

  const hasIncomeData = useMemo(
    () => entries.some(e => e.medianHouseholdIncome != null),
    [entries]
  )

  // Memoize affordability tier map to avoid recalculating on every render
  const tierMap = useMemo(() => {
    if (!affordability) return new Map<string, AffordabilityTier>()

    const map = new Map<string, AffordabilityTier>()
    for (const entry of entries) {
      map.set(entry.zip, getEntryTier(entry, affordability))
    }
    return map
  }, [entries, affordability])

  useEffect(() => {
    if (highlightedZip && highlightedRowRef.current) {
      highlightedRowRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [highlightedZip])

  if (!entries.length) return null

  function handleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  // Memoize sorted array to avoid sorting on every render
  const sorted = useMemo(() => {
    return [...entries].sort((a, b) => {
      const aVal = sortKey === 'driveMinutes' ? commuteTimes?.[a.zip] ?? null : a[sortKey] ?? null
      const bVal = sortKey === 'driveMinutes' ? commuteTimes?.[b.zip] ?? null : b[sortKey] ?? null
      if (aVal === null && bVal === null) return 0
      if (aVal === null) return 1
      if (bVal === null) return -1
      const cmp = aVal < bVal ? -1 : aVal > bVal ? 1 : 0
      return sortDir === 'asc' ? cmp : -cmp
    })
  }, [entries, sortKey, sortDir, commuteTimes])

  const arrow = (key: SortKey) =>
    sortKey === key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''

  return (
    <div className="overflow-auto max-h-64 border border-gray-200 rounded-lg">
      <table className="w-full text-sm min-w-[500px]" aria-label="Housing data by ZIP code">
        <thead className="bg-gray-50 sticky top-0">
          <tr>
            <th
              onClick={() => handleSort('zip')}
              aria-sort={sortKey === 'zip' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
              scope="col"
              className="text-left px-3 py-2 text-gray-600 font-medium cursor-pointer hover:text-gray-900 whitespace-nowrap"
            >
              ZIP{arrow('zip')}
            </th>
            <th
              onClick={() => handleSort('medianHomeValue')}
              aria-sort={sortKey === 'medianHomeValue' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
              scope="col"
              className="text-right px-3 py-2 text-gray-600 font-medium cursor-pointer hover:text-gray-900 whitespace-nowrap"
            >
              Home Value{arrow('medianHomeValue')}
            </th>
            <th
              onClick={() => handleSort('medianRent')}
              aria-sort={sortKey === 'medianRent' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
              scope="col"
              className="text-right px-3 py-2 text-gray-600 font-medium cursor-pointer hover:text-gray-900 whitespace-nowrap"
            >
              Rent{arrow('medianRent')}
            </th>
            {commuteTimes && (
              <th
                onClick={() => handleSort('driveMinutes')}
                aria-sort={sortKey === 'driveMinutes' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                scope="col"
                title="Free-flow driving time without traffic"
                className="text-right px-3 py-2 text-gray-600 font-medium cursor-pointer hover:text-gray-900 whitespace-nowrap"
              >
                Drive{arrow('driveMinutes')}
              </th>
            )}
            {hasIncomeData && (
              <th
                onClick={() => handleSort('medianHouseholdIncome')}
                aria-sort={sortKey === 'medianHouseholdIncome' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                scope="col"
                title="Median household income"
                className="text-right px-3 py-2 text-gray-600 font-medium cursor-pointer hover:text-gray-900 whitespace-nowrap hidden md:table-cell"
              >
                Income{arrow('medianHouseholdIncome')}
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {sorted.map((entry) => {
            const tier = tierMap.get(entry.zip) ?? 'unknown'
            const isHighlighted = entry.zip === highlightedZip

            const handleKeyDown = (e: React.KeyboardEvent) => {
              if ((e.key === 'Enter' || e.key === ' ') && onZipClick) {
                e.preventDefault()
                onZipClick(entry.lat, entry.lon, entry.zip)
              }
            }

            return (
            <tr
              key={entry.zip}
              ref={isHighlighted ? highlightedRowRef : undefined}
              tabIndex={onZipClick ? 0 : undefined}
              onKeyDown={handleKeyDown}
              className={`${tierBgClass[tier]} hover:brightness-95 ${onZipClick ? 'cursor-pointer' : ''} ${isHighlighted ? 'ring-2 ring-blue-400 ring-inset' : ''} focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:outline-none py-3 md:py-2`}
              onClick={() => onZipClick?.(entry.lat, entry.lon, entry.zip)}
            >
              <td className="px-3 py-2 font-mono text-gray-700">
                {entry.zip}
                {entry.name && (
                  <span className="text-gray-500 font-sans ml-1 text-xs">{entry.name}</span>
                )}
              </td>
              <td className="text-right px-3 py-2 text-gray-700" title={hpiNote(entry.hpiLevel) ?? undefined}>
                {formatCurrency(entry.medianHomeValue)}
              </td>
              <td className="text-right px-3 py-2 text-gray-700">
                {formatCurrency(entry.medianRent)}
              </td>
              {commuteTimes && (
                <td className="text-right px-3 py-2 text-gray-700 whitespace-nowrap">
                  {commuteTimes[entry.zip] === undefined ? '-' : commuteTimes[entry.zip] === 0 ? 'Work' : `${commuteTimes[entry.zip]} min`}
                </td>
              )}
              {hasIncomeData && (
                <td className="text-right px-3 py-2 text-gray-700 hidden md:table-cell">
                  {formatCurrency(entry.medianHouseholdIncome ?? null)}
                </td>
              )}
            </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
