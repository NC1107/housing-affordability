import { type ReactNode } from 'react'
import type { AffordabilityInputs, AffordabilityTier, HousingDataEntry, HousingStats } from '../../types'
import type { HousingBudget } from '../../services/budget'
import { describeDti } from '../../services/defaults'
import type { LocalCosts } from '../../services/localCosts'
import { calculateComfortablePrice, getEffectiveMaxPrice } from '../../services/mortgage'
import { compareRentVsBuy } from '../../services/rentVsBuy'
import type { TierCounts } from '../../services/tiers'
import type { Verdict } from '../../services/verdict'
import { formatBounded, formatCurrency, formatNumber } from '../../utils/format'
import { isTopCoded } from '../../shared/dataContract'
import CollapsibleSection from '../CollapsibleSection'
import HousingSummary from '../HousingSummary'
import InfoTip from '../InfoTip'
import ResultsTable, { listingCount, listingNoun, type ResultsListing } from '../ResultsTable'
import SponsorCard from '../SponsorCard'
import TierBadge, { TIER_WORD } from '../TierBadge'
import { TabList, TabPanel, type TabDef } from '../layout/Tabs'
import BudgetDetails from './BudgetDetails'
import { comparisonText } from './ZipDetail'
import { formatDrive } from '../../services/rushHour'

export type AreaTab = 'summary' | 'zips' | 'compare'

const AREA_TABS: readonly TabDef<AreaTab>[] = [
  { id: 'summary', label: 'Summary' },
  { id: 'zips', label: 'ZIPs' },
  { id: 'compare', label: 'Compare' },
]

export interface AreaPanelProps {
  title: string
  verdict: Verdict
  hasIncome: boolean
  loading: boolean
  stats: HousingStats | null
  counts: TierCounts | null
  affordability: AffordabilityInputs
  formInputs: AffordabilityInputs
  budget: HousingBudget | null
  maxPrice: number | null
  local: LocalCosts
  context: 'commute' | 'state' | 'nationwide' | 'none'
  stateName?: string
  stateCode: string | null
  listing: ResultsListing
  showUnaffordableToggle: boolean
  showUnaffordable: boolean
  onShowUnaffordable: (value: boolean) => void
  onExpand: () => void
  boundaryStatus: string | null
  /** Comparison rows: the current ZIP first, then pinned ones. */
  compareEntries: HousingDataEntry[]
  currentZip: string | null
  tierByZip: ReadonlyMap<string, AffordabilityTier>
  onCompareRemove: (zip: string) => void
  onCompareClear: () => void
  /** Takes the visitor to the current ZIP field, so a comparison has something to be measured against. */
  onAddCurrentZip: () => void
  /** Drive minutes by ZIP while a commute filter is on. */
  commuteTimes: Record<string, number> | null
  /** The drive times are rush hour estimates. */
  rushHour: boolean
  onZipClick: (lat: number, lon: number, zip: string) => void
  tab: AreaTab
  onTab: (tab: AreaTab) => void
  /** One list under another instead of tabs, for the phone sheet. */
  stacked?: boolean
  headingRef?: React.Ref<HTMLHeadingElement>
}

function Tile({ label, value, info, sub }: { label: string; value: string; info?: ReactNode; sub?: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-gray-200 bg-gray-50 p-3">
      <div className="flex min-h-6 items-center gap-1 text-xs leading-snug text-gray-700">
        <span className="min-w-0">{label}</span>
        {info}
      </div>
      <div className="text-lg font-semibold text-gray-900">{value}</div>
      {sub && <div className="text-xs text-gray-700">{sub}</div>}
    </div>
  )
}

function TierBar({ counts }: { counts: TierCounts }) {
  if (counts.withData === 0) return null
  const parts: { tier: AffordabilityTier; count: number }[] = [
    { tier: 'affordable', count: counts.affordable },
    { tier: 'stretch', count: counts.stretch },
    { tier: 'unaffordable', count: counts.unaffordable },
  ]
  return (
    <div className="space-y-1.5">
      <ul aria-label="ZIPs by tier" className="grid grid-cols-3 gap-2 text-sm text-gray-800">
        {parts.map(({ tier, count }) => (
          <li key={tier}>
            <TierBadge tier={tier} />
            <span className="block pl-4 font-semibold tabular-nums text-gray-900"><span className="sr-only"> </span>{formatNumber(count)}</span>
          </li>
        ))}
      </ul>
      <ThinNote counts={counts} />
    </div>
  )
}

function ThinNote({ counts }: { counts: TierCounts }) {
  if (counts.thin === 0) return null
  const fitting = counts.thinFit > 0 ? `, ${formatNumber(counts.thinFit)} of which would fit` : ''
  return (
    <p className="text-xs text-gray-700" data-testid="thin-data-note">
      Plus {formatNumber(counts.thin)} {counts.thin === 1 ? 'ZIP' : 'ZIPs'} with thin data{fitting}. They are not counted above and keep a low confidence flag in the list.
    </p>
  )
}

function SummaryBlock(props: AreaPanelProps) {
  const { affordability, hasIncome, counts, budget, local, stats, formInputs, maxPrice } = props
  const isRent = affordability.tenure === 'rent'
  const dti = describeDti(affordability)
  const comfortablePrice = hasIncome && !isRent ? calculateComfortablePrice(affordability, local) : null
  const rentVsBuy =
    comfortablePrice !== null && affordability.currentRent !== null && comfortablePrice > 0
      ? compareRentVsBuy(comfortablePrice, affordability, local, stats?.medianRent ?? null)
      : null

  if (!hasIncome || !budget) {
    return <p className="text-sm text-gray-700">Enter your annual income in the You column and this area fills in with what you can afford.</p>
  }
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {isRent ? (
          <>
            <Tile label="Comfortable rent" value={`${formatCurrency(budget.comfortableMonthly)}/mo`} sub={`${affordability.comfortPct}% of take-home pay`} info={<InfoTip term="comfortable-price" />} />
            <Tile label="Lender max" sub={dti} value={`${formatCurrency(budget.lenderMaxMonthly)}/mo`} info={<InfoTip term="lender-max" />} />
          </>
        ) : (
          <>
            <Tile label="Comfortable price" value={formatCurrency(comfortablePrice)} sub={`${affordability.comfortPct}% of take-home pay`} info={<InfoTip term="comfortable-price" />} />
            <Tile
              label="Lender max"
              value={formatCurrency(getEffectiveMaxPrice(affordability, local))}
              sub={affordability.cashForDownPayment === null ? dti : `${dti}, limited by your cash if lower`}
              info={<InfoTip term="lender-max" />}
            />
          </>
        )}
      </div>
      {counts && <TierBar counts={counts} />}
      {rentVsBuy && (
        <section aria-labelledby="summary-rvb" data-testid="summary-rent-vs-buy" className="rounded-xl border border-gray-200 p-3 text-sm text-gray-800">
          <h3 id="summary-rvb" className="mb-1 flex items-center gap-1 font-semibold text-gray-900">
            Rent vs buy <InfoTip term="rent-vs-buy" />
          </h3>
          <p>Buying at the comfortable price costs {formatCurrency(rentVsBuy.buy.total)}/mo.</p>
          {rentVsBuy.vsCurrentRent && <p className="font-medium">{comparisonText('your current rent', rentVsBuy.vsCurrentRent)}</p>}
          {rentVsBuy.vsZipRent && <p className="font-medium">{comparisonText('the area median rent', rentVsBuy.vsZipRent)}</p>}
        </section>
      )}
      <CollapsibleSection title="Budget details" defaultExpanded={false}>
        <BudgetDetails inputs={props.affordability} effectiveInputs={formInputs} budget={budget} maxPrice={maxPrice} local={local} />
      </CollapsibleSection>
    </div>
  )
}

function SummaryTab(props: AreaPanelProps) {
  return (
    <div className="space-y-4">
      {!props.stacked && <p className="text-base font-semibold leading-snug text-gray-900" data-testid="verdict">{props.verdict.headline}</p>}
      {props.boundaryStatus && <p className="text-xs italic text-gray-700">{props.boundaryStatus}</p>}
      <SummaryBlock {...props} />
      <CollapsibleSection title="Area details" defaultExpanded={false} badge={props.counts ? formatNumber(props.counts.withData) : props.stats ? formatNumber(props.stats.zipCount) : undefined}>
        <HousingSummary stats={props.stats} counts={props.counts} loading={props.loading} tenure={props.affordability.tenure} context={props.context} stateName={props.stateName} />
      </CollapsibleSection>
      <SponsorCard state={props.stateCode} />
    </div>
  )
}

function ListTab(props: AreaPanelProps) {
  const { listing, showUnaffordableToggle, showUnaffordable, onShowUnaffordable, counts } = props
  const shown = counts ? counts.affordable + counts.stretch + counts.thinFit : 0
  const total = counts?.total ?? 0
  const count = listingCount(listing)
  const withDataNote =
    counts && listing.kind === 'zips' && showUnaffordable && counts.withData < counts.total
      ? `${formatNumber(counts.withData)} have ${props.affordability.tenure === 'rent' ? 'rent' : 'home value'} data; the other ${formatNumber(counts.total - counts.withData)} have no tier.`
      : null
  const pinnedExtra = listing.kind === 'zips' && listing.pinnedZip !== null && listing.entries.length > listing.count
  return (
    <div className="space-y-3">
      {showUnaffordableToggle && (
        <div className="flex items-center justify-between gap-2 text-sm">
          <label className="flex min-h-6 cursor-pointer items-center gap-2 pointer-coarse:min-h-11">
            <input type="checkbox" checked={showUnaffordable} onChange={(e) => onShowUnaffordable(e.target.checked)} className="size-4 accent-blue-600" />
            <span className="text-gray-900">Show over-budget ZIPs</span>
          </label>
          <span className="text-xs text-gray-700">
            {showUnaffordable ? `All ${formatNumber(total)} ZIPs shown` : `${formatNumber(shown)} shown, ${formatNumber(total - shown)} hidden`}
          </span>
        </div>
      )}
      {count > 0 ? (
        <>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-900">{formatNumber(count)} {listingNoun(listing)}</h3>
            <button type="button" onClick={props.onExpand} className="touch-target inline-flex items-center gap-1 rounded-lg px-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50">
              <svg className="size-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
              </svg>
              Expand view
            </button>
          </div>
          {withDataNote && <p className="text-xs text-gray-700" data-testid="zip-data-note">{withDataNote}</p>}
          {pinnedExtra && <p className="text-xs text-gray-700">Your current ZIP is listed first for comparison and is not in the count.</p>}
          <ResultsTable listing={listing} />
        </>
      ) : (
        <p className="text-sm text-gray-700">No ZIPs to list for this area yet.</p>
      )}
    </div>
  )
}

interface CompareCell {
  text: string
  /** Difference from the current ZIP, shown under the figure. */
  delta?: string
  best?: boolean
}

const signed = (diff: number, unit = '') => (diff === 0 ? 'same' : `${diff > 0 ? '+' : '-'}${formatCurrency(Math.abs(diff))}${unit}`)

function CompareTab(props: AreaPanelProps) {
  const { compareEntries, affordability, hasIncome, tierByZip, currentZip, commuteTimes, rushHour } = props
  const addCurrent = !currentZip && (
    <button type="button" onClick={props.onAddCurrentZip} className="ctl w-full rounded-lg border border-edge bg-white px-3 text-sm font-medium text-blue-700 hover:bg-gray-50">
      Add your current ZIP
    </button>
  )
  if (compareEntries.length === 0) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-gray-700">Open a ZIP and choose Add to compare. Each one shows here next to the others, with what it costs against your current ZIP.</p>
        {addCurrent}
      </div>
    )
  }
  const reference = compareEntries.find((entry) => entry.zip === currentZip) ?? null
  const rentNow = affordability.currentRent
  const monthly = new Map(
    compareEntries.map((entry) => [
      entry.zip,
      hasIncome && entry.medianHomeValue !== null ? compareRentVsBuy(entry.medianHomeValue, affordability, entry, entry.medianRent).buy.total : null,
    ]),
  )
  const referenceMonthly = reference ? monthly.get(reference.zip) ?? null : null
  const lowestMonthly = Math.min(...[...monthly.values()].filter((value): value is number => value !== null))
  const lowestRent = Math.min(...compareEntries.map((entry) => entry.medianRent).filter((value): value is number => value !== null))
  const lowestValue = Math.min(...compareEntries.map((entry) => entry.medianHomeValue).filter((value): value is number => value !== null))
  const several = compareEntries.length > 1
  const delta = (value: number | null, base: number | null, unit = ''): string | undefined =>
    reference && value !== null && base !== null ? signed(value - base, unit) : undefined

  const rows: { label: string; cells: CompareCell[] }[] = [
    ...(hasIncome ? [{ label: 'Tier', cells: compareEntries.map((entry) => ({ text: TIER_WORD[tierByZip.get(entry.zip) ?? 'unknown'] })) }] : []),
    {
      label: 'Home value',
      cells: compareEntries.map((entry) => ({
        text: formatBounded(entry.medianHomeValue, isTopCoded(entry.quality, 'value'), 'No data'),
        delta: entry === reference ? undefined : delta(entry.medianHomeValue, reference?.medianHomeValue ?? null),
        best: several && entry.medianHomeValue === lowestValue,
      })),
    },
    {
      label: 'Median rent',
      cells: compareEntries.map((entry) => ({
        text: entry.medianRent === null ? 'No data' : `${formatBounded(entry.medianRent, isTopCoded(entry.quality, 'rent'))}/mo`,
        delta: entry === reference ? undefined : delta(entry.medianRent, reference?.medianRent ?? null, '/mo'),
        best: several && entry.medianRent === lowestRent,
      })),
    },
    ...(hasIncome
      ? [{
          label: 'Monthly to buy',
          cells: compareEntries.map((entry) => {
            const value = monthly.get(entry.zip) ?? null
            return {
              text: value === null ? 'No data' : `${formatCurrency(value)}/mo`,
              delta: entry === reference ? undefined : delta(value, referenceMonthly, '/mo'),
              best: several && value !== null && value === lowestMonthly,
            }
          }),
        }]
      : []),
    ...(hasIncome && rentNow !== null
      ? [{
          label: 'Vs your rent',
          cells: compareEntries.map((entry) => {
            const value = monthly.get(entry.zip) ?? null
            return { text: value === null ? 'No data' : signed(value - rentNow, '/mo') }
          }),
        }]
      : []),
    ...(commuteTimes
      ? [{
          label: rushHour ? 'Drive to work at rush hour' : 'Drive to work',
          cells: compareEntries.map((entry) => {
            const minutes = commuteTimes[entry.zip]
            return { text: minutes === undefined ? 'No data' : formatDrive(minutes, rushHour) }
          }),
        }]
      : []),
  ]

  return (
    <div className="space-y-2">
      {addCurrent}
      <div className="overflow-x-auto rounded-xl border border-gray-200">
        <table className="w-full border-collapse text-xs">
          <caption className="sr-only">Compared ZIPs. The lowest figure in each row is marked.</caption>
          <thead>
            <tr className="border-b border-gray-200 align-top">
              <th scope="col" className="sticky left-0 bg-white p-2 text-left font-normal text-gray-700"><span className="sr-only">Measure</span></th>
              {compareEntries.map((entry) => {
                const isCurrent = entry.zip === currentZip
                return (
                  <th key={entry.zip} scope="col" className="min-w-24 p-2 text-left font-normal">
                    <div className="flex items-start justify-between gap-1">
                      <button type="button" onClick={() => props.onZipClick(entry.lat, entry.lon, entry.zip)} className="min-w-0 rounded text-left">
                        <span className="block font-mono text-sm font-semibold text-gray-900">{entry.zip}</span>
                        <span className="block truncate text-gray-700">{entry.name}</span>
                        {isCurrent && <span className="mt-0.5 inline-block rounded bg-blue-100 px-1.5 py-0.5 text-xs font-medium text-blue-800">Your ZIP</span>}
                      </button>
                      {!isCurrent && (
                        <button type="button" onClick={() => props.onCompareRemove(entry.zip)} aria-label={`Remove ${entry.zip} from compare`} className="touch-target -mr-1.5 -mt-1.5 inline-grid shrink-0 place-items-center rounded-lg text-gray-700 hover:bg-gray-100">
                          <svg className="size-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
                        </button>
                      )}
                    </div>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-b border-gray-100 last:border-0">
                <th scope="row" className="sticky left-0 bg-white p-2 text-left font-normal text-gray-700">{row.label}</th>
                {row.cells.map((cell, index) => (
                  <td key={compareEntries[index].zip} className={`p-2 tabular-nums ${cell.best ? 'bg-green-50 font-semibold text-green-800' : 'text-gray-900'}`}>
                    {cell.text}
                    {cell.best && <span className="sr-only"> (lowest)</span>}
                    {cell.delta && <span className="block font-normal text-gray-700">{cell.delta}</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {compareEntries.some((entry) => entry.zip !== currentZip) && (
        <button type="button" onClick={props.onCompareClear} className="ctl rounded-lg px-2 text-sm font-medium text-blue-700 hover:bg-blue-50">Clear compared ZIPs</button>
      )}
    </div>
  )
}

const ID_PREFIX = 'area'

export default function AreaPanel(props: AreaPanelProps) {
  const { tab, onTab, stacked, title } = props
  const heading = (
    <h2 ref={props.headingRef} tabIndex={-1} className="text-base font-bold text-gray-900 outline-none">
      {title}
    </h2>
  )
  if (stacked) {
    return (
      <div className="space-y-5">
        {heading}
        <SummaryTab {...props} />
        <section aria-labelledby="stack-zips" className="space-y-2">
          <h3 id="stack-zips" className="sr-only">{props.listing.kind === 'states' ? 'States' : 'ZIPs'}</h3>
          <ListTab {...props} />
        </section>
        <section aria-labelledby="stack-compare" className="space-y-2">
          <h3 id="stack-compare" className="text-sm font-semibold text-gray-900">Compare</h3>
          <CompareTab {...props} />
        </section>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      {heading}
      <TabList tabs={AREA_TABS} selected={tab} onSelect={onTab} label="Area views" idPrefix={ID_PREFIX} />
      <TabPanel idPrefix={ID_PREFIX} id="summary" active={tab === 'summary'}><SummaryTab {...props} /></TabPanel>
      <TabPanel idPrefix={ID_PREFIX} id="zips" active={tab === 'zips'}><ListTab {...props} /></TabPanel>
      <TabPanel idPrefix={ID_PREFIX} id="compare" active={tab === 'compare'}><CompareTab {...props} /></TabPanel>
    </div>
  )
}
