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
  onZipClick: (lat: number, lon: number, zip: string) => void
  tab: AreaTab
  onTab: (tab: AreaTab) => void
  /** One list under another instead of tabs, for the phone sheet. */
  stacked?: boolean
  headingRef?: React.Ref<HTMLHeadingElement>
}

/** `pairedLabel` keeps the value on one line with the neighboring tile when this one's label wraps. */
function Tile({ label, value, info, sub, pairedLabel = false }: { label: string; value: string; info?: ReactNode; sub?: string; pairedLabel?: boolean }) {
  return (
    <div className="min-w-0 rounded-xl border border-gray-200 bg-gray-50 p-3">
      <div className={`flex items-start gap-1 text-xs leading-snug text-gray-700 ${pairedLabel ? 'min-h-9' : ''}`}>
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
    <ul aria-label="ZIPs by tier" className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-800">
      {parts.map(({ tier, count }) => (
        <li key={tier}>
          <TierBadge tier={tier} label={`${TIER_WORD[tier]} ${formatNumber(count)}`} />
        </li>
      ))}
    </ul>
  )
}

function SummaryBlock(props: AreaPanelProps) {
  const { affordability, hasIncome, counts, budget, local, stats, formInputs, maxPrice } = props
  const isRent = affordability.tenure === 'rent'
  const lenderLabel = `Lender max (${describeDti(affordability)})`
  const comfortablePrice = hasIncome && !isRent ? calculateComfortablePrice(affordability, local) : null
  const rentVsBuy =
    comfortablePrice !== null && affordability.currentRent !== null && comfortablePrice > 0
      ? compareRentVsBuy(comfortablePrice, affordability, local, stats?.medianRent ?? null)
      : null

  if (!hasIncome || !budget) {
    return <p className="text-sm text-gray-700">Enter your annual income in the You column and this area fills in with what you can afford.</p>
  }
  const fitValue = counts && counts.withData > 0 ? `${formatNumber(counts.affordable + counts.stretch)}/${formatNumber(counts.withData)}` : '-'
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {isRent ? (
          <>
            <Tile pairedLabel label="Comfortable Rent" value={`${formatCurrency(budget.comfortableMonthly)}/mo`} sub={`${affordability.comfortPct}% of take-home pay`} info={<InfoTip term="comfortable-price" />} />
            <Tile pairedLabel label={lenderLabel} value={`${formatCurrency(budget.lenderMaxMonthly)}/mo`} info={<InfoTip term="lender-max" />} />
          </>
        ) : (
          <>
            <Tile pairedLabel label="Comfortable Price" value={formatCurrency(comfortablePrice)} sub={`${affordability.comfortPct}% of take-home pay`} info={<InfoTip term="comfortable-price" />} />
            <Tile
              pairedLabel
              label={lenderLabel}
              value={formatCurrency(getEffectiveMaxPrice(affordability, local))}
              sub={affordability.cashForDownPayment === null ? undefined : 'limited by your cash if lower'}
              info={<InfoTip term="lender-max" />}
            />
          </>
        )}
        <div className="col-span-2">
          <Tile label="Affordable or stretch ZIPs" value={fitValue} sub={counts ? `${formatNumber(counts.stretch)} are a stretch` : undefined} info={<InfoTip term="stretch" />} />
        </div>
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
      <p className="text-base font-semibold leading-snug text-gray-900" data-testid="verdict">{props.verdict.headline}</p>
      {props.boundaryStatus && <p className="text-xs italic text-gray-700">{props.boundaryStatus}</p>}
      <SummaryBlock {...props} />
      <CollapsibleSection title="Area details" defaultExpanded={false} badge={props.stats ? formatNumber(props.stats.zipCount) : undefined}>
        <HousingSummary stats={props.stats} counts={props.counts} loading={props.loading} tenure={props.affordability.tenure} context={props.context} stateName={props.stateName} />
      </CollapsibleSection>
      <SponsorCard state={props.stateCode} />
    </div>
  )
}

function ListTab(props: AreaPanelProps) {
  const { listing, showUnaffordableToggle, showUnaffordable, onShowUnaffordable, counts } = props
  const shown = counts ? counts.affordable + counts.stretch : 0
  const total = counts?.total ?? 0
  const count = listingCount(listing)
  return (
    <div className="space-y-3">
      {showUnaffordableToggle && (
        <div className="flex items-center justify-between gap-2 text-sm">
          <label className="flex min-h-6 cursor-pointer items-center gap-2 pointer-coarse:min-h-11">
            <input type="checkbox" checked={showUnaffordable} onChange={(e) => onShowUnaffordable(e.target.checked)} className="size-4 accent-blue-600" />
            <span className="text-gray-900">Show unaffordable ZIPs</span>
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
              Expand View
            </button>
          </div>
          <ResultsTable listing={listing} />
        </>
      ) : (
        <p className="text-sm text-gray-700">No ZIPs to list for this area yet.</p>
      )}
    </div>
  )
}

function CompareTab(props: AreaPanelProps) {
  const { compareEntries, affordability, hasIncome, tierByZip, currentZip } = props
  if (compareEntries.length === 0) {
    return (
      <p className="text-sm text-gray-700">
        Add your current ZIP in the You column, or open a ZIP and choose Add to compare. Each one shows here next to the others.
      </p>
    )
  }
  const rentNow = affordability.currentRent
  return (
    <div className="space-y-2">
      {!currentZip && <p className="text-xs text-gray-700">Your current ZIP is not set. Add it in the You column to pin it here.</p>}
      <ul aria-label="Compared ZIPs" className="space-y-2">
        {compareEntries.map((entry) => {
          const buy = hasIncome && entry.medianHomeValue !== null ? compareRentVsBuy(entry.medianHomeValue, affordability, entry, entry.medianRent).buy.total : null
          const isCurrent = entry.zip === currentZip
          return (
            <li key={entry.zip} className="rounded-xl border border-gray-200 p-3">
              <div className="flex items-start justify-between gap-2">
                <button type="button" onClick={() => props.onZipClick(entry.lat, entry.lon, entry.zip)} className="touch-target min-w-0 rounded text-left">
                  <span className="font-mono text-sm font-semibold text-gray-900">{entry.zip}</span>
                  {isCurrent && <span className="ml-2 rounded bg-blue-100 px-1.5 py-0.5 text-xs font-medium text-blue-800">Your ZIP</span>}
                  <span className="block truncate text-xs text-gray-700">{entry.name}</span>
                </button>
                {!isCurrent && (
                  <button type="button" onClick={() => props.onCompareRemove(entry.zip)} aria-label={`Remove ${entry.zip} from compare`} className="touch-target inline-grid shrink-0 place-items-center rounded-lg text-gray-700 hover:bg-gray-100">
                    <svg className="size-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
                  </button>
                )}
              </div>
              <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-gray-700">
                {hasIncome && <><dt>Tier</dt><dd className="text-right"><TierBadge tier={tierByZip.get(entry.zip) ?? 'unknown'} /></dd></>}
                <dt>Home value</dt><dd className="text-right tabular-nums text-gray-900">{formatBounded(entry.medianHomeValue, isTopCoded(entry.quality, 'value'), '-')}</dd>
                <dt>Median rent</dt><dd className="text-right tabular-nums text-gray-900">{formatBounded(entry.medianRent, isTopCoded(entry.quality, 'rent'), '-')}</dd>
                {buy !== null && <><dt>Monthly to buy</dt><dd className="text-right tabular-nums text-gray-900">{formatCurrency(buy)}</dd></>}
                {buy !== null && rentNow !== null && <><dt>Vs your rent</dt><dd className="text-right tabular-nums text-gray-900">{buy - rentNow >= 0 ? '+' : '-'}{formatCurrency(Math.abs(buy - rentNow))}/mo</dd></>}
              </dl>
            </li>
          )
        })}
      </ul>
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
