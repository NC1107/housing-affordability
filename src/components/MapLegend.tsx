import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import type { AffordabilityInputs, Tenure } from '../types'
import type { LegendMode } from '../map/types'
import { NO_DATA_FILL_OPACITY } from '../utils/mapExpressions'
import { MAP_PALETTES, type MapPalette } from '../utils/mapPalette'
import { useResolvedTheme } from '../theme/useTheme'

interface MapLegendProps {
  mode: LegendMode
  affordability?: AffordabilityInputs
  tenure?: Tenure
  commuteActive?: boolean
}

const WIDE_SCREEN_QUERY = '(min-width: 1280px)'

function startsExpanded(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(WIDE_SCREEN_QUERY).matches
}

export default function MapLegend({ mode, affordability, tenure = 'buy', commuteActive = false }: MapLegendProps) {
  const [expanded, setExpanded] = useState(startsExpanded)
  const bodyId = useId()
  const palette = MAP_PALETTES[useResolvedTheme()]
  if (mode === 'hidden') return null

  const title = mode === 'choropleth' ? 'Share of ZIPs affordable or stretch' : `${tenure === 'rent' ? 'Rent' : 'Home price'} vs your budget`
  const previewColors = mode === 'choropleth'
    ? [palette.choropleth[0].color, palette.choropleth[3].color, palette.choropleth[5].color]
    : [palette.tierFill.affordable, palette.tierFill.stretch, palette.tierFill.unaffordable]

  return (
    <div
      className="absolute bottom-16 right-2 z-10 w-[min(15rem,calc(100%-1rem))] rounded-lg border border-gray-300 bg-white/95 text-gray-700 shadow-lg backdrop-blur-sm md:bottom-8 md:right-3"
      role="region"
      aria-label="Map legend"
    >
      <button
        type="button"
        onClick={() => setExpanded((open) => !open)}
        aria-expanded={expanded}
        aria-controls={bodyId}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-semibold text-gray-900 focus-visible:outline-2 focus-visible:outline-blue-600"
      >
        <span className="flex-1 leading-tight">{title}</span>
        {!expanded && (
          <span className="flex gap-0.5" aria-hidden="true">
            {previewColors.map((color) => (
              <span key={color} className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
            ))}
          </span>
        )}
        <svg className={`h-3 w-3 shrink-0 text-gray-500 transition-transform ${expanded ? '' : 'rotate-180'}`} viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2 4.5 6 8.5 10 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div id={bodyId} hidden={!expanded} className="space-y-1 border-t border-gray-200 px-2.5 py-2">
        {mode === 'choropleth' ? <ChoroplethRows palette={palette} /> : <ZipRows palette={palette} affordability={affordability} tenure={tenure} commuteActive={commuteActive} />}
      </div>
    </div>
  )
}

function ChoroplethRows({ palette }: { palette: MapPalette }) {
  return (
    <>
      {[...palette.choropleth].reverse().map((step) => (
        <LegendRow key={step.label} swatch={<Swatch color={step.color} />} label={step.label} />
      ))}
      <LegendRow swatch={<NoDataSwatch palette={palette} />} label="No data" />
      <p className="pt-1 text-[11px] leading-tight text-gray-500">Click a state to see its ZIP codes</p>
    </>
  )
}

function ZipRows({ palette, affordability, tenure, commuteActive }: { palette: MapPalette; affordability?: AffordabilityInputs; tenure: Tenure; commuteActive: boolean }) {
  const comfortPct = affordability?.comfortPct ?? 30
  const cost = tenure === 'rent' ? 'Rent' : 'Price'
  return (
    <>
      <LegendRow swatch={<Swatch color={palette.tierFill.affordable} />} label="Affordable" note={`${cost} within ${comfortPct}% of take-home`} />
      <LegendRow swatch={<Swatch color={palette.tierFill.stretch} />} label="Stretch" note="Above budget, within lender max" />
      <LegendRow swatch={<Swatch color={palette.tierFill.unaffordable} />} label="Unaffordable" note="Above lender max" />
      <LegendRow swatch={<NoDataSwatch palette={palette} />} label="No data" note="No housing data for this ZIP" />
      {commuteActive && (
        <LegendRow
          swatch={<span className="block h-3.5 w-3.5 rounded-sm border" style={{ borderColor: palette.reachLine }} />}
          label="Within drive time"
          note="Outlined in blue"
        />
      )}
    </>
  )
}

function Swatch({ color }: { color: string }) {
  return <span className="block h-3.5 w-3.5 rounded-sm" style={{ backgroundColor: color }} />
}

function NoDataSwatch({ palette }: { palette: MapPalette }) {
  return (
    <span className="block h-3.5 w-3.5 overflow-hidden rounded-sm border" style={{ borderColor: palette.noDataLine }}>
      <span className="block h-full w-full" style={{ backgroundColor: palette.noDataFill, opacity: NO_DATA_FILL_OPACITY }} />
    </span>
  )
}

function LegendRow({ swatch, label, note }: { swatch: ReactNode; label: string; note?: string }) {
  return (
    <div className="flex min-h-7 items-center gap-2">
      <span className="shrink-0" aria-hidden="true">{swatch}</span>
      <span className="min-w-0 text-xs leading-tight">
        <span className="font-medium text-gray-800">{label}</span>
        {note && <span className="block text-[11px] text-gray-500">{note}</span>}
      </span>
    </div>
  )
}
