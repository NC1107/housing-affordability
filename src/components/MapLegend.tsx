import { useEffect, useId, useRef, useState } from 'react'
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
  /** Where the card opens: above a chip at the bottom of the map, or below one at the top edge. */
  placement?: 'above' | 'below'
}

/** Collapsed to a chip so it never covers the data; the card opens away from the nearest map edge. */
export default function MapLegend({ mode, affordability, tenure = 'buy', commuteActive = false, placement = 'above' }: MapLegendProps) {
  const [expanded, setExpanded] = useState(false)
  const bodyId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const palette = MAP_PALETTES[useResolvedTheme()]

  useEffect(() => {
    if (!expanded) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setExpanded(false)
    }
    function onPointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setExpanded(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [expanded])

  if (mode === 'hidden') return null

  const title = mode === 'choropleth' ? 'Share of ZIPs affordable or stretch' : `${tenure === 'rent' ? 'Rent' : 'Home price'} vs your budget`
  const previewColors = mode === 'choropleth'
    ? [palette.choropleth[0].color, palette.choropleth[3].color, palette.choropleth[5].color]
    : [palette.tierFill.affordable, palette.tierFill.stretch, palette.tierFill.unaffordable]

  return (
    <div ref={rootRef} className="relative" role="region" aria-label="Map legend">
      <div
        id={bodyId}
        hidden={!expanded}
        className={`absolute w-60 max-w-[calc(100vw-1.5rem)] space-y-1 overflow-y-auto rounded-xl border border-gray-500 bg-white p-3 text-gray-700 shadow-lg
          ${placement === 'below' ? 'right-0 top-full mt-2 max-h-[calc(100dvh-9rem)]' : 'bottom-full left-0 mb-2 max-h-[calc(100dvh-8rem)]'}`}
      >
        <p className="text-xs font-semibold text-gray-900">{title}</p>
        {mode === 'choropleth' ? <ChoroplethRows palette={palette} /> : <ZipRows palette={palette} affordability={affordability} tenure={tenure} commuteActive={commuteActive} />}
      </div>
      <button
        type="button"
        onClick={() => setExpanded((open) => !open)}
        aria-expanded={expanded}
        aria-controls={bodyId}
        className="touch-target inline-flex h-9 items-center gap-2 rounded-full border border-gray-500 bg-white/95 px-3 text-xs font-semibold text-gray-900 shadow-md pointer-coarse:h-11"
      >
        Legend
        <span className="flex gap-0.5" aria-hidden="true">
          {previewColors.map((color) => (
            <span key={color} className="size-2.5 rounded-sm border border-black/25" style={{ backgroundColor: color }} />
          ))}
        </span>
      </button>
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
      <p className="pt-1 text-xs leading-tight text-gray-700">Select a state to see its ZIP codes</p>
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
      <LegendRow swatch={<Swatch color={palette.tierFill.unaffordable} />} label="Over budget" note="Above lender max" />
      <LegendRow swatch={<NoDataSwatch palette={palette} />} label="No data" note="No housing data for this ZIP" />
      {commuteActive && (
        <LegendRow swatch={<span className="block size-3.5 rounded-sm border-2" style={{ borderColor: palette.reachLine }} />} label="Within drive time" note="Outlined in blue" />
      )}
    </>
  )
}

function Swatch({ color }: { color: string }) {
  return <span className="block size-3.5 rounded-sm border border-black/30" style={{ backgroundColor: color }} />
}

function NoDataSwatch({ palette }: { palette: MapPalette }) {
  return (
    <span className="block size-3.5 overflow-hidden rounded-sm border" style={{ borderColor: palette.noDataLine }}>
      <span className="block h-full w-full" style={{ backgroundColor: palette.noDataFill, opacity: NO_DATA_FILL_OPACITY }} />
    </span>
  )
}

function LegendRow({ swatch, label, note }: { swatch: ReactNode; label: string; note?: string }) {
  return (
    <div className="flex min-h-7 items-center gap-2">
      <span className="shrink-0" aria-hidden="true">{swatch}</span>
      <span className="min-w-0 text-xs leading-tight">
        <span className="font-medium text-gray-900">{label}</span>
        {note && <span className="block text-xs text-gray-700">{note}</span>}
      </span>
    </div>
  )
}
