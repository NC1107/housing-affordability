import type { AffordabilityInputs } from '../types'
import { NO_DATA_FILL, TIER_FILL } from '../utils/mapExpressions'

interface MapLegendProps {
  mode: 'choropleth' | 'zip' | 'hidden'
  affordability?: AffordabilityInputs
  commuteActive?: boolean
}

export default function MapLegend({ mode, affordability, commuteActive = false }: MapLegendProps) {
  if (mode === 'hidden') return null

  return (
    <div
      className="absolute bottom-16 right-2 md:bottom-4 md:right-4 bg-white/95 backdrop-blur-sm border border-gray-300 rounded-lg shadow-lg p-2 md:p-3 z-10 text-xs md:text-sm max-w-[200px] md:max-w-[260px]"
      role="region"
      aria-label="Map legend"
    >
      {mode === 'choropleth' ? (
        <ChoroplethLegend />
      ) : (
        <ZipLegend affordability={affordability} commuteActive={commuteActive} />
      )}
    </div>
  )
}

function ChoroplethLegend() {
  return (
    <div className="space-y-1 md:space-y-2">
      <div className="text-[10px] md:text-xs font-semibold text-gray-900">Share of ZIPs affordable or stretch</div>
      <div className="space-y-0.5 md:space-y-1">
        <LegendItem color="#15803d" label="80-100%" />
        <LegendItem color="#22c55e" label="60-79%" />
        <LegendItem color="#86efac" label="40-59%" />
        <LegendItem color="#fbbf24" label="20-39%" />
        <LegendItem color="#f97316" label="10-19%" />
        <LegendItem color="#dc2626" label="0-9%" />
      </div>
      <div className="text-[9px] md:text-xs text-gray-500 mt-1 md:mt-2 pt-1 md:pt-2 border-t border-gray-200 hidden md:block">
        Click a state to see ZIP codes
      </div>
    </div>
  )
}

function ZipLegend({ affordability, commuteActive }: { affordability?: AffordabilityInputs; commuteActive: boolean }) {
  const comfortPct = affordability?.comfortPct ?? 30
  const front = affordability?.frontDtiPct ?? 28
  const back = affordability?.backDtiPct ?? 36
  return (
    <div className="space-y-1 md:space-y-2">
      <div className="text-[10px] md:text-xs font-semibold text-gray-900">
        {affordability?.tenure === 'rent' ? 'Rent' : 'Home price'} vs your budget
      </div>
      <div className="space-y-0.5 md:space-y-1">
        <LegendItem color={TIER_FILL.affordable} label="Affordable" sublabel={`Within ${comfortPct}% of take-home pay`} />
        <LegendItem color={TIER_FILL.stretch} label="Stretch" sublabel={`Above that, within the lender max (${front}/${back} DTI)`} />
        <LegendItem color={TIER_FILL.unaffordable} label="Unaffordable" sublabel="Above the lender max" />
        <LegendItem color={NO_DATA_FILL} label="No data" border="dashed" />
        {commuteActive && <LegendItem color="#2563eb" label="Within drive time" border="outline" />}
      </div>
      <div className="hidden md:block text-xs text-gray-500 mt-2 pt-2 border-t border-gray-200">
        Estimates from your income inputs
      </div>
    </div>
  )
}

interface LegendItemProps {
  color: string
  label: string
  sublabel?: string
  border?: 'solid' | 'dashed' | 'outline'
}

function LegendItem({ color, label, sublabel, border = 'solid' }: LegendItemProps) {
  const swatchStyle =
    border === 'solid'
      ? { backgroundColor: color }
      : border === 'outline'
        ? { borderColor: color }
        : undefined
  const swatchBorder =
    border === 'dashed' ? 'border-2 border-dashed border-gray-400' : border === 'outline' ? 'border-2' : ''
  return (
    <div className="flex items-center gap-1.5 md:gap-2 text-[10px] md:text-xs">
      <div className={`w-3 h-3 md:w-4 md:h-4 rounded flex-shrink-0 ${swatchBorder}`} style={swatchStyle} aria-hidden="true" />
      <div>
        <div className="text-gray-700 font-medium leading-tight">{label}</div>
        {sublabel && <div className="text-gray-500 text-[9px] md:text-[10px] leading-tight hidden md:block">{sublabel}</div>}
      </div>
    </div>
  )
}
