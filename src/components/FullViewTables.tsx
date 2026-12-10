import { useCallback, useMemo } from 'react'
import { formatDrive } from '../services/rushHour'
import { buildZipRows, matchesZipFilter, type ZipRow } from '../services/zipRows'
import type { AffordabilityInputs, AffordabilityTier, HousingDataEntry, StateAffordability, Tenure } from '../types'
import { useResolvedTheme } from '../theme/useTheme'
import { formatBounded, formatCurrency } from '../utils/format'
import { appreciationLabel } from '../utils/hpiNote'
import { MAP_PALETTES } from '../utils/mapPalette'
import { useLayoutMode } from '../hooks/useLayoutMode'
import FullTable, { TIER_OPTIONS, tierRank, type Column } from './FullTable'

const NONE = 'No data'
const tierLabel = Object.fromEntries(TIER_OPTIONS.map((o) => [o.value, o.label])) as Record<AffordabilityTier, string>

const money = (value: number | null) => formatCurrency(value, NONE)
const moneyCsv = (value: number | null) => (value === null ? null : Math.round(value))

function TierBadge({ tier, lowConfidence }: { tier: AffordabilityTier; lowConfidence: boolean }) {
  const palette = MAP_PALETTES[useResolvedTheme()]
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className="h-2.5 w-2.5 shrink-0 rounded-full border border-gray-400"
        style={{ backgroundColor: tier === 'unknown' ? 'transparent' : palette.tierFill[tier] }}
      />
      {lowConfidence && tier !== 'unknown' ? `${tierLabel[tier]}, low confidence` : tierLabel[tier]}
    </span>
  )
}

function zipColumns(opts: { tenure: Tenure; showDrive: boolean; rushHour: boolean; showIncome: boolean; showTrend: boolean; showState: boolean; compact: boolean }): Column<ZipRow>[] {
  const columns: Column<ZipRow>[] = [
    { key: 'zip', label: 'ZIP', sticky: true, sort: (r) => r.zip, csv: (r) => r.zip, cell: (r) => (
        <span className="font-mono text-gray-900">
          {r.zip}
          {r.pinned && <span className="ml-2 rounded bg-blue-100 px-1.5 py-0.5 font-sans text-xs text-blue-800">Your ZIP</span>}
          {r.lowConfidence && !opts.compact && <span className="ml-2 font-sans text-xs text-gray-500" title="The survey margin of error is large for this ZIP">low confidence</span>}
        </span>
      ) },
    { key: 'city', label: 'City', sort: (r) => r.city.toLowerCase() || null, csv: (r) => r.city, cell: (r) => r.city || NONE },
    { key: 'state', label: 'State', hidden: !opts.showState, sort: (r) => r.state || null, csv: (r) => r.state, cell: (r) => r.state || NONE },
    {
      key: 'tier',
      label: 'Tier',
      title: `How this ZIP's median ${opts.tenure === 'rent' ? 'rent' : 'home value'} compares with your budget`,
      sort: (r) => tierRank(r.tier),
      csv: (r) => tierLabel[r.tier],
      cell: (r) => <TierBadge tier={r.tier} lowConfidence={r.lowConfidence} />,
    },
    {
      key: 'value',
      label: 'Home value',
      title: 'Median home value',
      align: 'right',
      ranks: true,
      sort: (r) => r.medianHomeValue,
      csv: (r) => r.medianHomeValue,
      cell: (r) => formatBounded(r.medianHomeValue, r.homeValueTopCoded, NONE),
    },
    {
      key: 'payment',
      label: 'Est. payment',
      title: 'Estimated monthly cost of the median home with your down payment, rate and term, including property tax, insurance, PMI and HOA',
      csvLabel: 'Est. monthly payment',
      align: 'right',
      sort: (r) => r.monthlyPayment,
      csv: (r) => moneyCsv(r.monthlyPayment),
      cell: (r) => (r.monthlyPayment === null ? NONE : `${money(r.monthlyPayment)}/mo`),
    },
    {
      key: 'ratio',
      label: 'Price / income',
      title: 'Median home value divided by your annual income',
      align: 'right',
      sort: (r) => r.priceToIncome,
      csv: (r) => (r.priceToIncome === null ? null : Number(r.priceToIncome.toFixed(2))),
      cell: (r) => (r.priceToIncome === null ? NONE : `${r.priceToIncome.toFixed(1)}x`),
    },
    {
      key: 'rent',
      label: 'Rent',
      title: 'Median monthly rent',
      align: 'right',
      ranks: true,
      sort: (r) => r.medianRent,
      csv: (r) => r.medianRent,
      cell: (r) => formatBounded(r.medianRent, r.rentTopCoded, NONE),
    },
    {
      key: 'rentPct',
      label: 'Rent / take-home',
      title: 'Median rent as a share of your estimated monthly take-home pay',
      csvLabel: 'Rent % of take-home',
      align: 'right',
      sort: (r) => r.rentPctTakeHome,
      csv: (r) => (r.rentPctTakeHome === null ? null : Number(r.rentPctTakeHome.toFixed(1))),
      cell: (r) => (r.rentPctTakeHome === null ? NONE : `${Math.round(r.rentPctTakeHome)}%`),
    },
  ]
  if (opts.showIncome) {
    columns.push({
      key: 'income',
      label: 'Household income',
      title: 'Median household income in the ZIP',
      align: 'right',
      sort: (r) => r.medianHouseholdIncome,
      csv: (r) => r.medianHouseholdIncome,
      cell: (r) => money(r.medianHouseholdIncome),
    })
  }
  if (opts.showTrend) {
    columns.push({
      key: 'trend',
      label: '5-yr change',
      title: `${appreciationLabel('zip5')} in home value. Left blank where only a metro or state trend is available.`,
      csvLabel: '5-year value change %',
      align: 'right',
      sort: (r) => r.appreciation5yr,
      csv: (r) => (r.appreciation5yr === null ? null : Number(r.appreciation5yr.toFixed(1))),
      cell: (r) => (r.appreciation5yr === null ? NONE : `${r.appreciation5yr >= 0 ? '+' : ''}${r.appreciation5yr.toFixed(1)}%`),
    })
  }
  if (opts.showDrive) {
    columns.push({
      key: 'drive',
      label: opts.rushHour ? 'Rush drive' : 'Off-peak drive',
      title: opts.rushHour
        ? 'Estimated rush hour drive time to your work ZIP: the off-peak time scaled by the Urban Mobility Report travel time index'
        : 'Estimated off-peak drive time to your work ZIP: OpenStreetMap routing adjusted to a mapping app\'s no-traffic time',
      csvLabel: opts.rushHour ? 'Rush hour drive minutes' : 'Off-peak drive minutes',
      align: 'right',
      sort: (r) => r.driveMinutes,
      csv: (r) => r.driveMinutes,
      cell: (r) => (r.driveMinutes === null ? NONE : r.driveMinutes === 0 ? 'Work' : formatDrive(r.driveMinutes)),
    })
  }
  return columns
}

interface ZipFullTableProps {
  entries: HousingDataEntry[]
  tierByZip: ReadonlyMap<string, AffordabilityTier>
  affordability: AffordabilityInputs
  commuteTimes: Record<string, number> | null
  rushHour: boolean
  onZipClick: (lat: number, lon: number, zip: string) => void
  onPick: () => void
  pinnedZip: string | null
}

const pinnedRow = (row: ZipRow) => row.pinned
const tierOf = (row: ZipRow) => row.tier
const lowConfidenceRow = (row: ZipRow) => row.lowConfidence
const rowKey = (row: ZipRow) => row.zip

export function ZipFullTable({ entries, tierByZip, affordability, commuteTimes, rushHour, onZipClick, onPick, pinnedZip }: ZipFullTableProps) {
  const rows = useMemo(() => buildZipRows(entries, tierByZip, affordability, commuteTimes, pinnedZip), [entries, tierByZip, affordability, commuteTimes, pinnedZip])
  const tenure = affordability.tenure
  const narrow = useLayoutMode() === 'narrow'
  const columns = useMemo(() => {
    const all = zipColumns({
      tenure,
      showDrive: commuteTimes !== null,
      rushHour,
      showIncome: rows.some((r) => r.medianHouseholdIncome !== null),
      showTrend: rows.some((r) => r.appreciation5yr !== null),
      showState: new Set(rows.map((r) => r.state)).size > 1,
      compact: narrow,
    }).filter((c) => !c.hidden)
    // A renter reads rent first, so its columns lead the price ones.
    if (tenure === 'rent' && !narrow) {
      const lead = ['zip', 'city', 'state', 'tier', 'rent', 'rentPct']
      return [...lead.flatMap((key) => all.filter((c) => c.key === key)), ...all.filter((c) => !lead.includes(c.key))]
    }
    // On a phone only the pinned ZIP column and about one more fit, so the price comes right after it and the tier, which wraps, follows.
    if (!narrow) return all
    const first = ['zip', tenure === 'rent' ? 'rent' : 'value', 'tier', 'payment']
    return [...first.flatMap((key) => all.filter((c) => c.key === key)), ...all.filter((c) => !first.includes(c.key))]
  }, [rows, tenure, commuteTimes, rushHour, narrow])
  const activate = useCallback(
    (row: ZipRow) => {
      onZipClick(row.lat, row.lon, row.zip)
      onPick()
    },
    [onZipClick, onPick],
  )

  return (
    <FullTable
      rows={rows}
      columns={columns}
      rowKey={rowKey}
      ariaLabel="Housing data by ZIP code, full view"
      searchLabel="Filter by ZIP or city"
      matches={matchesZipFilter}
      tierOf={tierOf}
      defaultSort={{ key: tenure === 'rent' ? 'rent' : 'value', dir: 'asc' }}
      csvName="affordzip-zips.csv"
      onRowActivate={activate}
      pinned={pinnedRow}
      sinkLast={lowConfidenceRow}
      noun={rows.length === 1 ? 'ZIP' : 'ZIPs'}
    />
  )
}

function stateColumns(): Column<StateAffordability>[] {
  const count = (key: string, label: string, pick: (s: StateAffordability) => number): Column<StateAffordability> => ({
    key,
    label,
    align: 'right',
    sort: pick,
    csv: pick,
    cell: (s) => pick(s).toLocaleString('en-US'),
  })
  return [
    { key: 'state', label: 'State', sticky: true, sort: (s) => s.stateName, csv: (s) => s.stateName, cell: (s) => <span className="font-medium text-gray-900">{s.stateName}</span> },
    { key: 'fit', label: 'Share fitting', title: 'Share of ZIPs that are affordable or a stretch', csvLabel: 'Percent affordable or stretch', align: 'right', sort: (s) => s.pctAffordable, csv: (s) => s.pctAffordable, cell: (s) => `${s.pctAffordable}%` },
    count('affordable', 'Affordable', (s) => s.affordableCount),
    count('stretch', 'Stretch', (s) => s.stretchCount),
    count('over', 'Over budget', (s) => s.unaffordableCount),
    count('zips', 'ZIPs', (s) => s.totalZips),
    { key: 'value', label: 'Home value', title: 'Median home value', align: 'right', sort: (s) => s.medianHomeValue, csv: (s) => s.medianHomeValue, cell: (s) => money(s.medianHomeValue) },
    { key: 'rent', label: 'Rent', title: 'Median monthly rent', align: 'right', sort: (s) => s.medianRent, csv: (s) => s.medianRent, cell: (s) => money(s.medianRent) },
  ]
}

const stateColumnSet = stateColumns()
const matchesState = (s: StateAffordability, query: string) => {
  const q = query.trim().toLowerCase()
  return !q || s.stateName.toLowerCase().includes(q) || s.state.toLowerCase() === q
}

export function StateFullTable({ states, onStateClick, onPick }: { states: StateAffordability[]; onStateClick: (code: string) => void; onPick: () => void }) {
  const activate = useCallback(
    (s: StateAffordability) => {
      onStateClick(s.state)
      onPick()
    },
    [onStateClick, onPick],
  )
  return (
    <FullTable
      rows={states}
      columns={stateColumnSet}
      rowKey={(s) => s.state}
      ariaLabel="States ranked by share of ZIPs within budget, full view"
      searchLabel="Filter by state"
      matches={matchesState}
      defaultSort={{ key: 'fit', dir: 'desc' }}
      csvName="affordzip-states.csv"
      onRowActivate={activate}
      noun={states.length === 1 ? 'state' : 'states'}
    />
  )
}
