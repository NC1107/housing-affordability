import { useEffect, useRef, type ReactNode } from 'react'
import type { HousingDataEntry, AffordabilityInputs, AffordabilityTier } from '../types'
import { calculateComfortablePrice, getAffordabilityTier, getRentTier } from '../services/mortgage'
import { appreciationLabel, hpiNote, showsAppreciation } from '../utils/hpiNote'
import { formatCurrency } from '../utils/format'
import InfoTip from './InfoTip'
import SearchHomes from './SearchHomes'
import SponsorCard from './SponsorCard'

interface ZipInfoBoxProps {
  entry: HousingDataEntry | null
  affordability?: AffordabilityInputs
  onClose: () => void
  onSetWorkZip?: (zip: string) => void
  isWorkZip?: boolean
  driveMinutes?: number | null
}

const tierConfig: Record<AffordabilityTier, { bg: string; border: string; text: string; label: string }> = {
  affordable: { bg: 'bg-green-50', border: 'border-green-300', text: 'text-green-800', label: 'Affordable' },
  stretch: { bg: 'bg-amber-50', border: 'border-amber-300', text: 'text-amber-800', label: 'Stretch' },
  unaffordable: { bg: 'bg-red-50', border: 'border-red-300', text: 'text-red-800', label: 'Over budget' },
  unknown: { bg: 'bg-gray-50', border: 'border-gray-300', text: 'text-gray-700', label: 'No data' },
}

export default function ZipInfoBox({ entry, affordability, onClose, onSetWorkZip, isWorkZip = false, driveMinutes }: ZipInfoBoxProps) {
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (entry) boxRef.current?.focus()
  }, [entry])

  useEffect(() => {
    if (!entry) return
    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    function handleClickOutside(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) onClose()
    }
    // Deferred so the click that opened the box does not close it again.
    const timeoutId = setTimeout(() => document.addEventListener('mousedown', handleClickOutside), 0)
    window.addEventListener('keydown', handleEscape)
    return () => {
      clearTimeout(timeoutId)
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [entry, onClose])

  if (!entry) return null

  const buyTier = affordability ? getAffordabilityTier(entry.medianHomeValue, affordability) : 'unknown'
  const rentTier = affordability ? getRentTier(entry.medianRent, affordability) : 'unknown'
  const tier = affordability?.tenure === 'rent' ? rentTier : buyTier
  const config = tierConfig[tier]
  const note = hpiNote(entry.hpiLevel)
  const comfortablePrice = affordability && affordability.tenure !== 'rent' ? calculateComfortablePrice(affordability) : null

  return (
    <div
      ref={boxRef}
      tabIndex={-1}
      role="dialog"
      aria-labelledby="zip-info-title"
      className={`absolute inset-x-0 bottom-0 z-20 max-h-[65%] overflow-y-auto rounded-t-2xl border-2 p-4 shadow-2xl outline-none
        md:inset-x-auto md:bottom-auto md:left-4 md:top-14 md:max-h-[calc(100%-5rem)] md:w-80 md:rounded-lg
        ${config.bg} ${config.border}`}
    >
      <div className="mb-3 flex items-start justify-between">
        <div>
          <h3 id="zip-info-title" className="text-lg font-bold text-gray-900">{entry.zip}</h3>
          {(entry.name || entry.state) && <div className="text-sm text-gray-600">{entry.name || entry.state}</div>}
        </div>
        <div className="-mr-1 -mt-1 flex items-center gap-1">
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${entry.lat},${entry.lon}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full p-1.5 transition-colors hover:bg-blue-100"
            aria-label="Open in Google Maps"
            title="Open in Google Maps"
          >
            <svg className="h-5 w-5 text-blue-700" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 transition-colors hover:bg-gray-200"
            aria-label="Close ZIP info"
          >
            <svg className="h-5 w-5 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        {([['Buy', buyTier], ['Rent', rentTier]] as const).map(([label, t]) => (
          <div key={label} className={`inline-flex items-center rounded-full border px-2.5 py-1 ${tierConfig[t].bg} ${tierConfig[t].border}`}>
            <span className={`text-xs font-semibold ${tierConfig[t].text}`}>{label}: {tierConfig[t].label}</span>
          </div>
        ))}
        {tier !== 'unknown' && affordability?.annualIncome && (
          <InfoTip term="comfortable-price" label="About these tiers">
            Based on {formatCurrency(affordability.annualIncome)} annual income and {affordability.comfortPct}% of take-home pay.
          </InfoTip>
        )}
      </div>

      <div className="space-y-2">
        <DataRow label="Median Home Value" value={formatCurrency(entry.medianHomeValue)} />
        <DataRow label="Median Rent" value={formatCurrency(entry.medianRent)} suffix="/mo" />
        {showsAppreciation(entry.hpiLevel) && entry.appreciation5yr != null && (
          <DataRow
            label={appreciationLabel(entry.hpiLevel)}
            value={`${entry.appreciation5yr >= 0 ? '+' : ''}${entry.appreciation5yr.toFixed(1)}%`}
          />
        )}
        {driveMinutes != null && (
          <DataRow label="Drive to work" value={driveMinutes === 0 ? 'Work ZIP' : `${driveMinutes} min`} info={<InfoTip term="drive-time-estimate" />} />
        )}
        {entry.medianHouseholdIncome != null && (
          <DataRow label="Median Household Income" value={formatCurrency(entry.medianHouseholdIncome)} />
        )}
      </div>

      {note && <p data-testid="hpi-note" className="mt-3 text-xs text-gray-600">{note}</p>}

      <div className="mt-3 border-t border-gray-200 pt-3">
        <SearchHomes key={entry.zip} zip={entry.zip} comfortablePrice={comfortablePrice} />
      </div>
      <div className="mt-3">
        <SponsorCard state={entry.state} zip={entry.zip} />
      </div>

      {onSetWorkZip && !isWorkZip && (
        <button
          type="button"
          onClick={() => onSetWorkZip(entry.zip)}
          className="mt-3 rounded text-xs text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-900 hover:decoration-blue-700
                     focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          Use as my work location
        </button>
      )}
    </div>
  )
}

interface DataRowProps {
  label: string
  value: string
  suffix?: string
  info?: ReactNode
}

function DataRow({ label, value, suffix, info }: DataRowProps) {
  return (
    <div className="flex items-baseline justify-between">
      <span className="text-sm text-gray-600">
        {label}
        {info && <span className="ml-1">{info}</span>}
      </span>
      <span className="text-sm font-semibold text-gray-900">
        {value}
        {suffix && <span className="font-normal text-gray-500">{suffix}</span>}
      </span>
    </div>
  )
}
