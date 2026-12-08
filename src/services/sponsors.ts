export interface Sponsor {
  id: string
  name: string
  brokerage: string
  licenseNumber: string
  licenseState: string
  /** States where the placement is sold. */
  states: string[]
  /** Optional narrowing to ZIP3 prefixes inside those states. */
  zip3?: string[]
  /** Path on this site. The CSP only allows self-hosted images. */
  photo?: string
  /** Absolute https URL. */
  url?: string
}

export interface SponsorTarget {
  state: string | null | undefined
  zip?: string | null
}

function matches(sponsor: Sponsor, { state, zip }: SponsorTarget): boolean {
  if (!state || !sponsor.states.includes(state)) return false
  if (!sponsor.zip3 || sponsor.zip3.length === 0) return true
  return !!zip && sponsor.zip3.includes(zip.slice(0, 3))
}

/**
 * A ZIP3 placement is more specific than a statewide one, so it wins. Ties keep file order, and nothing here
 * looks at the visitor's inputs: a sponsor never changes results.
 */
export function findSponsor(sponsors: readonly Sponsor[], target: SponsorTarget): Sponsor | null {
  const hits = sponsors.filter((sponsor) => matches(sponsor, target))
  return hits.find((sponsor) => sponsor.zip3 && sponsor.zip3.length > 0) ?? hits[0] ?? null
}

export function safePhoto(photo: string | undefined): string | null {
  return photo && photo.startsWith('/') && !photo.startsWith('//') ? photo : null
}

export function safeUrl(url: string | undefined): string | null {
  if (!url) return null
  try {
    return new URL(url).protocol === 'https:' ? url : null
  } catch {
    return null
  }
}
