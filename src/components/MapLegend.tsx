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
  /** A chip with the word on larger screens, a corner icon on phones. */
  icon?: boolean
}

/** Collapsed to a chip so it never covers the data; it opens upward from the chip. */
export default function MapLegend({ mode, affordability, tenure = 'buy', commuteActive = false, icon = false }: MapLegendProps) {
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
        className={`absolute bottom-full mb-2 w-60 max-w-[calc(100vw-1.5rem)] space-y-1 rounded-xl border border-gray-300 bg-white p-3 text-gray-700 shadow-lg ${icon ? 'right-0' : 'left-0'}`}
      >
        <p className="text-xs font-semibold text-gray-900">{title}</p>
        {mode === 'choropleth' ? <ChoroplethRows palette={palette} /> : <ZipRows palette={palette} affordability={affordability} tenure={tenure} commuteActive={commuteActive} />}
      </div>
      <button
        type="button"
        onClick={() => setExpanded((open) => !open)}
        aria-expanded={expanded}
        aria-controls={bodyId}
        aria-label={icon ? 'Legend' : undefined}
        className={`touch-target inline-flex items-center gap-2 rounded-full border border-gray-300 bg-white/95 px-3 text-xs font-semibold text-gray-900 shadow-md ${icon ? 'size-11 justify-center px-0' : 'h-9 pointer-coarse:h-11'}`}
      >
        {icon ? (
          <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M4 7h4M4 12h4M4 17h4M12 7h8M12 12h8M12 17h8" />
          </svg>
        ) : (
          <>
            Legend
            <span className="flex gap-0.5" aria-hidden="true">
              {previewColors.map((color) => (
                <span key={color} className="size-2.5 rounded-sm border border-black/25" style={{ backgroundColor: color }} />
              ))}
            </span>
          </>
        )}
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
      <LegendRow swatch={<Swatch color={palette.tierFill.unaffordable} />} label="Unaffordable" note="Above lender max" />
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
