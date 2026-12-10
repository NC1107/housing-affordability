import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import Chevron from './Chevron'
import { toCsv } from '../services/zipRows'
import type { AffordabilityTier } from '../types'
import { formatNumber } from '../utils/format'

export type CellValue = string | number | null

export interface Column<R> {
  key: string
  label: string
  /** Shown as a tooltip on the header and used as the CSV header when `csvLabel` is absent. */
  title?: string
  csvLabel?: string
  align?: 'left' | 'right'
  sticky?: boolean
  /** Left out of the table, for columns that carry nothing in the current view. */
  hidden?: boolean
  /** Sorting by this column ranks values, so rows flagged by `FullTableProps.sinkLast` stay below the others. */
  ranks?: boolean
  sort: (row: R) => CellValue
  cell: (row: R) => ReactNode
  csv: (row: R) => CellValue
}

export const TIER_OPTIONS: { value: AffordabilityTier; label: string }[] = [
  { value: 'affordable', label: 'Affordable' },
  { value: 'stretch', label: 'Stretch' },
  { value: 'unaffordable', label: 'Over budget' },
  { value: 'unknown', label: 'No data' },
]

const PAGE_SIZE = 100
const TIER_RANK: Record<AffordabilityTier, number> = { affordable: 0, stretch: 1, unaffordable: 2, unknown: 3 }

export function tierRank(tier: AffordabilityTier): number {
  return TIER_RANK[tier]
}

interface FullTableProps<R> {
  rows: readonly R[]
  columns: readonly Column<R>[]
  rowKey: (row: R) => string
  ariaLabel: string
  searchLabel: string
  matches: (row: R, query: string) => boolean
  tierOf?: (row: R) => AffordabilityTier
  defaultSort: { key: string; dir: 'asc' | 'desc' }
  csvName: string
  onRowActivate?: (row: R) => void
  noun: string
  /** Rows that stay at the top whatever the sort and filters, such as the visitor's current ZIP. */
  pinned?: (row: R) => boolean
  /** Rows whose figures are too uncertain to lead a ranked sort. */
  sinkLast?: (row: R) => boolean
}

type SortDir = 'asc' | 'desc'

function compare(a: CellValue, b: CellValue, dir: SortDir): number {
  if (a === null && b === null) return 0
  if (a === null) return 1
  if (b === null) return -1
  const cmp = typeof a === 'string' && typeof b === 'string' ? a.localeCompare(b) : a < b ? -1 : a > b ? 1 : 0
  return dir === 'asc' ? cmp : -cmp
}

const STICKY = 'sticky left-0 z-10 border-r border-gray-200 bg-white'

interface RowProps<R> {
  row: R
  columns: readonly Column<R>[]
  onActivate?: (row: R) => void
}

function RowInner<R>({ row, columns, onActivate }: RowProps<R>) {
  return (
    // Keyboard and screen reader users act through the button in the first column; clicking anywhere on the row is a pointer shortcut.
    <tr onClick={() => onActivate?.(row)} className={`group hover:bg-gray-50 ${onActivate ? 'cursor-pointer' : ''}`}>
      {columns.map((col) => (
        <td
          key={col.key}
          className={`h-9 whitespace-nowrap px-3 align-middle tabular-nums text-gray-700 pointer-coarse:h-11 ${col.align === 'right' ? 'text-right' : 'text-left'} ${col.sticky ? `${STICKY} group-hover:bg-gray-50` : ''}`}
        >
          {col.sticky && onActivate ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onActivate(row)
              }}
              className="-mx-1 inline-flex min-h-9 items-center rounded px-1 text-left focus-visible:outline-2 pointer-coarse:min-h-11 focus-visible:-outline-offset-2 focus-visible:outline-blue-600"
            >
              {col.cell(row)}
            </button>
          ) : (
            col.cell(row)
          )}
        </td>
      ))}
    </tr>
  )
}

const Row = memo(RowInner) as typeof RowInner

export default function FullTable<R>({
  rows,
  columns,
  rowKey,
  ariaLabel,
  searchLabel,
  matches,
  tierOf,
  defaultSort,
  csvName,
  onRowActivate,
  noun,
  pinned,
  sinkLast,
}: FullTableProps<R>) {
  const [sortKey, setSortKey] = useState(defaultSort.key)
  const [sortDir, setSortDir] = useState<SortDir>(defaultSort.dir)
  const [query, setQuery] = useState('')
  const [tierFilter, setTierFilter] = useState<AffordabilityTier | 'all'>('all')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const searchId = useId()

  const filtered = useMemo(
    () => rows.filter((row) => pinned?.(row) || ((tierFilter === 'all' || tierOf?.(row) === tierFilter) && matches(row, query))),
    [rows, tierFilter, tierOf, matches, query, pinned],
  )

  const sorted = useMemo(() => {
    const column = columns.find((c) => c.key === sortKey) ?? columns[0]
    const sinks = column.ranks && sinkLast ? sinkLast : null
    return [...filtered].sort(
      (a, b) =>
        Number(pinned?.(b) ?? false) - Number(pinned?.(a) ?? false) ||
        Number(sinks?.(a) ?? false) - Number(sinks?.(b) ?? false) ||
        compare(column.sort(a), column.sort(b), sortDir),
    )
  }, [filtered, columns, sortKey, sortDir, pinned, sinkLast])

  useEffect(() => setLimit(PAGE_SIZE), [rows, sortKey, sortDir, query, tierFilter])

  const visible = sorted.slice(0, limit)
  const arrow = (key: string) => (
    <span aria-hidden="true" className="inline-block w-3 text-center">{sortKey === key ? <Chevron direction={sortDir === 'asc' ? 'up' : 'down'} /> : null}</span>
  )

  const scrollerRef = useRef<HTMLDivElement>(null)
  const [moreToRight, setMoreToRight] = useState(false)
  const measure = useCallback(() => {
    const el = scrollerRef.current
    if (el) setMoreToRight(el.scrollWidth - el.clientWidth - el.scrollLeft > 4)
  }, [])
  useEffect(() => {
    measure()
    const el = scrollerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [measure, columns, visible.length])

  function handleSort(key: string) {
    if (key === sortKey) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  function downloadCsv() {
    const csv = toCsv(
      columns.map((c) => c.csvLabel ?? c.label),
      sorted.map((row) => columns.map((c) => c.csv(row))),
    )
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = csvName
    document.body.append(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  }

  const fieldClass =
    'h-9 rounded-lg border border-edge bg-white px-3 text-sm text-gray-900 placeholder:text-gray-600 focus-visible:outline-2 focus-visible:outline-offset-1 pointer-coarse:h-11'

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[11rem] flex-1 sm:max-w-xs">
          <label htmlFor={searchId} className="sr-only">{searchLabel}</label>
          <svg className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchLabel}
            className={`${fieldClass} w-full pl-8`}
          />
        </div>
        {tierOf && (
          <select
            aria-label="Filter by tier"
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value as AffordabilityTier | 'all')}
            className={fieldClass}
          >
            <option value="all">All tiers</option>
            {TIER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        )}
        <span className="mr-auto text-xs tabular-nums text-gray-600 sm:ml-auto sm:mr-0" aria-live="polite" data-testid="full-table-count">
          {sorted.length === rows.length
            ? `${formatNumber(rows.length)} ${noun}`
            : `${formatNumber(sorted.length)} of ${formatNumber(rows.length)} ${noun}`}
        </span>
        <button
          type="button"
          onClick={downloadCsv}
          disabled={sorted.length === 0}
          title="Download the rows that match the current filters"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-500 bg-white px-3 text-sm font-medium text-gray-800 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:h-11"
        >
          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 4v11m0 0-4-4m4 4 4-4M5 20h14" />
          </svg>
          CSV
        </button>
      </div>

      <div className="relative min-h-0 flex-1">
      <div ref={scrollerRef} onScroll={measure} className="h-full overflow-auto rounded-lg border border-gray-200">
        <table className="w-full min-w-max border-separate border-spacing-0 text-sm" aria-label={ariaLabel}>
          <thead className="sticky top-0 z-20 bg-gray-50">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  title={col.title}
                  aria-sort={sortKey === col.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  className={`border-b border-gray-200 bg-gray-50 px-3 font-medium text-gray-700 ${col.align === 'right' ? 'text-right' : 'text-left'} ${col.sticky ? 'sticky left-0 z-30 border-r' : ''}`}
                >
                  <button
                    type="button"
                    onClick={() => handleSort(col.key)}
                    className="inline-flex h-10 items-center gap-1 whitespace-nowrap rounded hover:text-gray-900 focus-visible:outline-2 focus-visible:-outline-offset-2 pointer-coarse:h-11"
                  >
                    {col.align === 'right' && arrow(col.key)}
                    {col.label}
                    {col.align !== 'right' && arrow(col.key)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="[&>tr>td]:border-b [&>tr>td]:border-gray-100">
            {visible.map((row) => (
              <Row key={rowKey(row)} row={row} columns={columns} onActivate={onRowActivate} />
            ))}
          </tbody>
        </table>
        {sorted.length === 0 && <p className="p-6 text-center text-sm text-gray-600">Nothing matches these filters.</p>}
      </div>
      {moreToRight && (
        <div aria-hidden="true" data-testid="table-scroll-cue" className="pointer-events-none absolute inset-y-px right-px w-5 rounded-r-lg bg-gradient-to-l from-white to-transparent" />
      )}
      </div>

      {limit < sorted.length && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setLimit(limit + PAGE_SIZE)}
            className="flex-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            Show {Math.min(PAGE_SIZE, sorted.length - limit)} more ({limit} of {formatNumber(sorted.length)})
          </button>
          <button
            type="button"
            onClick={() => setLimit(sorted.length)}
            className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            Show all
          </button>
        </div>
      )}
    </div>
  )
}
