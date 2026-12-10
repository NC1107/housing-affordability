import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import type { AffordabilityInputs, HousingDataEntry } from '../../types'
import { isAgeRestrictedZip, isLowConfidence, isOlderPopulationZip, isReliable, isTaxRateEstimated, isTaxRateLowerBound, isTopCoded } from '../../shared/dataContract'
import { AGE_RESTRICTED_ZIPS } from '../../shared/ageRestricted'
import { calculateComfortablePrice, getAffordabilityTier, getRentTier } from '../../services/mortgage'
import { breakEvenLine, estimateBreakEven, type BreakEven } from '../../services/breakEven'
import { compareRentVsBuy, type RentComparison } from '../../services/rentVsBuy'
import { appreciationLabel, hpiNote, showsAppreciation } from '../../utils/hpiNote'
import { formatBounded, formatCurrency, formatTaxRate } from '../../utils/format'
import type { DriveEstimates } from '../../services/rushHour'
import InfoTip from '../InfoTip'
import SearchHomes from '../SearchHomes'
import SponsorCard from '../SponsorCard'
import TierBadge from '../TierBadge'

interface ZipDetailProps {
  entry: HousingDataEntry
  affordability: AffordabilityInputs
  hasIncome: boolean
  /** Name of the list the card returns to, for the back control. */
  backLabel: string
  onBack: () => void
  onSetWorkZip?: (zip: string) => void
  isWorkZip: boolean
  /** Both drive time estimates to the work ZIP, whichever one the filter uses. */
  drive: DriveEstimates | null
  inCompare: boolean
  onToggleCompare: () => void
  /** Opens the Compare tab; offered once this ZIP is in the comparison. */
  onViewCompare?: () => void
}

export function comparisonText(label: string, comparison: RentComparison): string {
  const gap = Math.round(Math.abs(comparison.difference))
  if (gap === 0) return `About the same as ${label} (${formatCurrency(comparison.rent)})`
  return `${formatCurrency(gap)} ${comparison.difference > 0 ? 'more' : 'less'} a month than ${label} (${formatCurrency(comparison.rent)})`
}

function driveRow({ offPeak, rush }: DriveEstimates): { value: string; suffix?: string; wrapAtSuffix?: boolean } {
  if (offPeak === 0) return { value: 'Work ZIP' }
  if (rush === null) return { value: `about ${offPeak} min off-peak` }
  return { value: `about ${offPeak} min off-peak,`, suffix: rush === offPeak ? 'same at rush hour' : `${rush} at rush hour`, wrapAtSuffix: true }
}

/** wrapAtSuffix lets a long value break between its two parts, which a space outside both nowrap spans permits. */
function DataRow({ label, value, suffix, info, wrapAtSuffix = false }: { label: string; value: string; suffix?: string; info?: ReactNode; wrapAtSuffix?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2 text-sm">
      <span className={`flex items-center gap-1 text-gray-700 ${suffix ? 'shrink-0' : ''}`}>
        {label}
        {info}
      </span>
      <span className="text-right font-semibold text-gray-900">
        <span className="whitespace-nowrap">{value}</span>
        {suffix && wrapAtSuffix && ' '}
        {suffix && <span className="whitespace-nowrap font-normal text-gray-600">{suffix}</span>}
      </span>
    </div>
  )
}

function breakEvenTip(result: BreakEven): string {
  if (result.kind !== 'months' && result.kind !== 'not-within-horizon') return 'The ZIP median rent is the rent of a comparable home, so the comparison needs it, a home value and enough cash to close.'
  const { used } = result
  const appreciation = used.appreciationIsDefault
    ? `${used.defaultAppreciationPct}% a year because this ZIP has no 5-year price change of its own`
    : `${used.appreciationPct.toFixed(1)}% a year from the ZIP's 5-year change${used.appreciationWasCapped ? `, held between ${used.minAppreciationPct}% and ${used.maxAppreciationPct}%` : ''}`
  return `Rent at the ZIP median, growing ${used.rentGrowthPct}% a year, against buying and selling: down payment, closing costs, loan payments, tax, insurance, upkeep (${used.maintenancePct}% of value), ${used.sellingCostPct}% selling costs and ${used.opportunityRatePct}% a year the cash could have earned elsewhere. Home value grows ${appreciation}. Tax deductions are left out and years are rounded up. It compares the median rent of all rentals in the ZIP, not of homes like this one, with the median home value, and assumes the renter does not invest the monthly difference, so it is a rough guide.`
}

function RentVsBuyBlock({ entry, inputs }: { entry: HousingDataEntry; inputs: AffordabilityInputs }) {
  const result = compareRentVsBuy(entry.medianHomeValue ?? 0, inputs, entry, entry.medianRent)
  const { buy } = result
  const rows: Array<[string, number]> = [
    ['Principal and interest', buy.principal],
    ['Property tax', buy.tax],
    ['Insurance', buy.insurance],
    ['Mortgage insurance', buy.pmi],
    ['HOA', buy.hoa],
  ]
  const breakEven = estimateBreakEven({
    price: entry.medianHomeValue ?? 0,
    inputs,
    local: entry,
    monthlyRent: entry.medianRent,
    appreciation5yrPct: showsAppreciation(entry.hpiLevel) ? entry.appreciation5yr ?? null : null,
  })
  return (
    <section aria-labelledby="rvb-title" data-testid="rent-vs-buy" className="space-y-3 border-t border-gray-200 pt-3 text-xs text-gray-700">
      <h3 id="rvb-title" className="flex items-center gap-1 text-sm font-semibold text-gray-900">
        Rent vs buy
        <InfoTip term="rent-vs-buy" />
      </h3>
      <div className="space-y-1">
        <div className="flex justify-between text-sm">
          <span className="text-gray-700">{result.priceIsLowerBound ? 'Monthly cost to buy, at least' : 'Monthly cost to buy'}</span>
          <span className="font-semibold text-gray-900">{result.priceIsLowerBound ? 'At least ' : ''}{formatCurrency(buy.total)}/mo</span>
        </div>
        {rows.filter(([, amount]) => amount > 0).map(([label, amount]) => (
          <div key={label} className="flex justify-between"><span>{label}</span><span>{formatCurrency(amount)}</span></div>
        ))}
        <p className="pt-1">
          {buy.downPct.toFixed(1)}% down ({formatCurrency(buy.downPayment)}) and {formatCurrency(buy.closingCosts)} closing costs
          <span className="ml-1 inline-flex align-middle">
            <InfoTip label="About these assumptions">
              Property tax {formatTaxRate(inputs.propertyTaxRate ?? entry.propertyTaxRate ?? 0, inputs.propertyTaxRate === null && isTaxRateLowerBound(entry.quality), isTaxRateEstimated(entry.quality))} and insurance {formatCurrency(inputs.annualInsurance ?? entry.annualInsurance ?? 0)} a year.
              The ZIP median rent is gross rent and includes utilities; the cost to buy leaves out utilities and upkeep.
              Equity and appreciation are not counted in the monthly figures.
            </InfoTip>
          </span>
        </p>
      </div>
      <div className="space-y-1 font-medium text-gray-900">
        {result.vsCurrentRent && <div data-testid="vs-current-rent">{comparisonText('your current rent', result.vsCurrentRent)}</div>}
        {result.vsZipRent && <div data-testid="vs-zip-rent">{comparisonText('the ZIP median rent', result.vsZipRent)}</div>}
        <div data-testid="break-even" className="flex items-center gap-1">
          {breakEvenLine(breakEven)}{result.priceIsLowerBound && (breakEven.kind === 'months' || breakEven.kind === 'not-within-horizon') ? ' (price is a floor)' : ''}
          <InfoTip label="About the break-even estimate">{breakEvenTip(breakEven)}</InfoTip>
        </div>
      </div>
      {!result.withinCash && (
        <div data-testid="cash-short" className="text-amber-800">
          Short on cash: you need {formatCurrency(buy.shortfall)} more for closing costs and a 3% down payment.
        </div>
      )}
    </section>
  )
}

export default function ZipDetail({ entry, affordability, hasIncome, backLabel, onBack, onSetWorkZip, isWorkZip, drive, inCompare, onToggleCompare, onViewCompare }: ZipDetailProps) {
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
  }, [entry.zip])

  const buyTier = hasIncome ? getAffordabilityTier(entry.medianHomeValue, affordability, entry) : 'unknown'
  const rentTier = hasIncome ? getRentTier(entry.medianRent, affordability) : 'unknown'
  const note = hpiNote(entry.hpiLevel)
  const comfortablePrice = hasIncome && affordability.tenure !== 'rent' ? calculateComfortablePrice(affordability, entry) : null
  const lowConfidence = isLowConfidence(entry.quality)

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    event.preventDefault()
    onBack()
  }

  return (
    <article aria-labelledby="zip-info-title" onKeyDown={onKeyDown} data-testid="zip-detail" className="space-y-3">
      <div className="sticky top-0 z-10 -mx-4 -mt-4 space-y-1 border-b border-gray-100 bg-white px-4 pb-2 pt-4">
      <button
        type="button"
        onClick={onBack}
        className="touch-target -ml-1 inline-flex items-center gap-1 rounded-lg px-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50"
      >
        <svg className="size-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m12 4-6 6 6 6" />
        </svg>
        Back to {backLabel}
      </button>

      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 id="zip-info-title" ref={headingRef} tabIndex={-1} className="text-xl font-bold text-gray-900 outline-none">{entry.zip}</h2>
          {(entry.name || entry.state) && <p className="truncate text-sm text-gray-700">{entry.name || entry.state}</p>}
        </div>
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${entry.lat},${entry.lon}`}
          target="_blank"
          rel="noopener noreferrer"
          className="touch-target inline-grid shrink-0 place-items-center rounded-lg text-blue-700 hover:bg-blue-50"
          aria-label="Open in Google Maps (opens in a new tab)"
          title="Open in Google Maps"
        >
          <svg className="size-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        </a>
      </div>
      </div>

      {hasIncome && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-900">
          <span className="whitespace-nowrap"><span className="text-gray-700">Buy: </span><TierBadge tier={buyTier} lowConfidence={!isReliable(entry.quality, 'value')} /></span>
          <span className="inline-flex items-center whitespace-nowrap">
            <span><span className="text-gray-700">Rent: </span><TierBadge tier={rentTier} lowConfidence={!isReliable(entry.quality, 'rent')} /></span>
            <InfoTip term="comfortable-price" label="About these tiers">
              {`Based on ${formatCurrency(affordability.annualIncome ?? 0)} annual income and ${affordability.comfortPct}% of take-home pay.`}
            </InfoTip>
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        {onSetWorkZip && !isWorkZip && (
          <button type="button" onClick={() => onSetWorkZip(entry.zip)} className="ctl rounded-lg border border-gray-300 bg-white px-3 py-1 text-center text-sm font-medium leading-tight text-blue-700 hover:bg-gray-50">
            Use as my work location
          </button>
        )}
        <button type="button" aria-pressed={inCompare} onClick={onToggleCompare} className="ctl rounded-lg border border-gray-300 bg-white px-3 py-1 text-center text-sm font-medium leading-tight text-blue-700 hover:bg-gray-50">
          {inCompare ? 'Remove from compare' : 'Add to compare'}
        </button>
        {inCompare && onViewCompare && (
          <button type="button" onClick={onViewCompare} className="ctl col-span-2 rounded-lg px-3 text-center text-sm font-medium text-blue-700 hover:bg-blue-50">
            See it in Compare
          </button>
        )}
      </div>

      <div className="space-y-1.5">
        <DataRow label="Median home value" value={formatBounded(entry.medianHomeValue, isTopCoded(entry.quality, 'value'), 'No data')} info={note ? <InfoTip term="hpi" label="About this home value"><span data-testid="hpi-note">{note}</span></InfoTip> : undefined} />
        <DataRow label="Median rent" value={formatBounded(entry.medianRent, isTopCoded(entry.quality, 'rent'), 'No data')} suffix={entry.medianRent === null ? undefined : '/mo'} />
        {showsAppreciation(entry.hpiLevel) && entry.appreciation5yr != null && (
          <DataRow
            label={appreciationLabel(entry.hpiLevel)}
            value={`${entry.appreciation5yr >= 0 ? '+' : ''}${entry.appreciation5yr.toFixed(1)}%`}
            info={<InfoTip term="appreciation" />}
          />
        )}
        {drive && <DataRow label="Drive to work" {...driveRow(drive)} info={<InfoTip term="drive-time-estimate" />} />}
        {entry.medianHouseholdIncome != null && <DataRow label="Median household income" value={formatCurrency(entry.medianHouseholdIncome)} />}
        {isAgeRestrictedZip(entry.quality) && (
          <div data-testid="age-restricted-note" className="text-sm text-gray-800">
            Age-restricted (55+) community{AGE_RESTRICTED_ZIPS[entry.zip] ? `: ${AGE_RESTRICTED_ZIPS[entry.zip].community}` : ''}. Much of the housing here is limited to older buyers, so these prices may not apply to you.
          </div>
        )}
        {!isAgeRestrictedZip(entry.quality) && isOlderPopulationZip(entry.quality) && (
          <div data-testid="older-population-note" className="text-sm text-gray-800">
            Older population: median age 65 or more. It may include 55+ communities.
          </div>
        )}
        {lowConfidence && (
          <div className="flex items-center gap-1 text-sm text-gray-800">
            Low confidence
            <InfoTip term="margin-of-error" label="Why confidence is low">
              <span data-testid="low-confidence-note">The survey margin of error or population is too small to pin these figures down.</span>
            </InfoTip>
          </div>
        )}
      </div>

      {hasIncome && entry.medianHomeValue !== null && <RentVsBuyBlock entry={entry} inputs={affordability} />}

      <div className="border-t border-gray-200 pt-3">
        <SearchHomes key={entry.zip} zip={entry.zip} comfortablePrice={comfortablePrice} />
      </div>
      <SponsorCard state={entry.state} zip={entry.zip} />

    </article>
  )
}
