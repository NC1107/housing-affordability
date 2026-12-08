import { formatNumber } from '../utils/format'

export interface VerdictInput {
  hasIncome: boolean
  loading: boolean
  tenure: 'buy' | 'rent'
  /** ZIPs with a value for the chosen tenure in the area in view. */
  withData: number
  affordable: number
  stretch: number
  /** "Maryland", "nationwide" or "within a 45 min drive". */
  scope: string
}

export interface Verdict {
  /** One line for the live region. */
  short: string
  /** The shortest form, for the peek bar and the Results button, where the income is already in front of it. */
  compact: string
  /** Headline for the summary. */
  headline: string
  fit: number
}

export function describeVerdict(input: VerdictInput): Verdict {
  const { hasIncome, loading, withData, affordable, stretch, scope, tenure } = input
  const fit = affordable + stretch
  if (!hasIncome) {
    const prompt = 'Enter your income to see where you can afford'
    return { short: prompt, compact: prompt, headline: prompt, fit: 0 }
  }
  if (loading) return { short: 'Loading housing data...', compact: 'Loading housing data...', headline: 'Loading housing data...', fit: 0 }
  if (withData === 0) {
    const none = `No ZIPs with ${tenure === 'rent' ? 'rent' : 'home value'} data ${scope}`
    return { short: none, compact: none, headline: none, fit: 0 }
  }
  const counts = `${formatNumber(fit)} of ${formatNumber(withData)} ZIPs ${scope}`
  const place = scope === 'nationwide' ? '' : ` ${scope}`
  return {
    short: `${counts} fit your ${tenure === 'rent' ? 'rent' : 'budget'}`,
    compact: `${formatNumber(fit)} of ${formatNumber(withData)} ZIPs${place} fit`,
    headline: `${counts} fit your budget`,
    fit,
  }
}
