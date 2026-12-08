import type { AffordabilityTier } from '../types'
import { useResolvedTheme } from '../theme/useTheme'
import { MAP_PALETTES } from '../utils/mapPalette'

export const TIER_WORD: Record<AffordabilityTier, string> = {
  affordable: 'Affordable',
  stretch: 'Stretch',
  unaffordable: 'Over budget',
  unknown: 'No data',
}

/** Tier is always the word plus a dot, so it never rests on color alone. The border keeps pale dots visible on white. */
export default function TierBadge({ tier, label }: { tier: AffordabilityTier; label?: string }) {
  const palette = MAP_PALETTES[useResolvedTheme()]
  const known = tier !== 'unknown'
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span
        aria-hidden="true"
        className="size-2.5 shrink-0 rounded-full border"
        style={{ backgroundColor: known ? palette.tierFill[tier] : 'transparent', borderColor: known ? palette.tierLine[tier] : palette.noDataLine }}
      />
      {label ?? TIER_WORD[tier]}
    </span>
  )
}
