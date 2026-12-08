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
/** A tier that rests on a thin survey sample says so in the word itself, so it never reads as a plain verdict. */
export function tierWord(tier: AffordabilityTier, lowConfidence: boolean): string {
  return lowConfidence && tier !== 'unknown' ? `${TIER_WORD[tier]}, low confidence` : TIER_WORD[tier]
}

export default function TierBadge({ tier, label, lowConfidence = false }: { tier: AffordabilityTier; label?: string; lowConfidence?: boolean }) {
  const palette = MAP_PALETTES[useResolvedTheme()]
  const known = tier !== 'unknown'
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className="size-2.5 shrink-0 rounded-full border"
        style={{ backgroundColor: known ? palette.tierFill[tier] : 'transparent', borderColor: known ? palette.tierLine[tier] : palette.noDataLine }}
      />
      {label ?? tierWord(tier, lowConfidence)}
    </span>
  )
}
