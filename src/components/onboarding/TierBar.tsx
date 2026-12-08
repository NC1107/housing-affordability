import type { CSSProperties } from 'react'
import { MAP_PALETTES } from '../../utils/mapPalette'
import type { TierCounts } from '../../services/tiers'
import type { TierShares } from '../../services/onboarding'

const ROWS = [
  { key: 'affordable', word: 'Affordable' },
  { key: 'stretch', word: 'Stretch' },
  { key: 'unaffordable', word: 'Over budget' },
] as const

function colors(key: (typeof ROWS)[number]['key']): CSSProperties {
  return {
    '--tier-fill': MAP_PALETTES.light.tierFill[key],
    '--tier-line': MAP_PALETTES.light.tierLine[key],
    '--tier-fill-dark': MAP_PALETTES.dark.tierFill[key],
    '--tier-line-dark': MAP_PALETTES.dark.tierLine[key],
  } as CSSProperties
}

const SWATCH = 'border bg-(--tier-fill) border-(--tier-line) dark:bg-(--tier-fill-dark) dark:border-(--tier-line-dark)'

interface TierBarProps {
  shares: TierShares
  counts: TierCounts
}

/** Share of ZIPs per tier as a bar. Each tier is also named with its percentage, so color is never the only cue. */
export default function TierBar({ shares, counts }: TierBarProps) {
  const summary = ROWS.map(({ key, word }) => `${word} ${shares[key]} percent`).join(', ')
  return (
    <div>
      <div role="img" aria-label={`Share of ZIPs: ${summary}`} className="flex h-4 overflow-hidden rounded-full border border-gray-300">
        {ROWS.map(({ key }) =>
          shares[key] > 0 ? <span key={key} style={{ ...colors(key), width: `${shares[key]}%` }} className={`block h-full ${SWATCH} border-y-0`} /> : null,
        )}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-900">
        {ROWS.map(({ key, word }) => (
          <li key={key} className="flex items-center gap-2">
            <span aria-hidden="true" style={colors(key)} className={`size-3 shrink-0 rounded-full ${SWATCH}`} />
            <span className="whitespace-nowrap">
              <span className="font-semibold">{word}</span> {shares[key]}%
              <span className="text-gray-600"> ({counts[key].toLocaleString('en-US')})</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
