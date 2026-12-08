import { SPONSORS } from '../data/sponsorList'
import { findSponsor, safePhoto, safeUrl, type Sponsor } from '../services/sponsors'

interface SponsorCardProps {
  state: string | null | undefined
  zip?: string | null
  /** Overrides the shipped list, for tests. */
  sponsors?: readonly Sponsor[]
}

/**
 * Renders nothing unless a sponsor is sold for the area. It takes no user input, sends nothing about the visitor
 * and never changes any result.
 */
export default function SponsorCard({ state, zip, sponsors = SPONSORS }: SponsorCardProps) {
  const sponsor = findSponsor(sponsors, { state, zip })
  if (!sponsor) return null
  const photo = safePhoto(sponsor.photo)
  const url = safeUrl(sponsor.url)

  return (
    <aside
      aria-label="Sponsored local agent"
      data-testid="sponsor-card"
      className="rounded-lg border border-gray-300 bg-white p-3 text-left text-gray-900"
    >
      <p className="!m-0 inline-block rounded border border-gray-400 px-1.5 py-0.5 text-xs font-semibold text-gray-700">Sponsored</p>
      <div className="mt-2 flex items-start gap-3">
        {photo && <img src={photo} alt="" width={48} height={48} className="size-12 shrink-0 rounded-full object-cover" />}
        <div className="min-w-0 text-sm">
          <p className="!m-0 font-semibold text-gray-900">{sponsor.name}</p>
          <p className="!m-0 text-gray-700">{sponsor.brokerage}</p>
          <p className="!m-0 text-xs text-gray-600">
            License {sponsor.licenseNumber}, {sponsor.licenseState}
          </p>
        </div>
      </div>
      {url && (
        <a
          href={url}
          target="_blank"
          rel="sponsored noopener"
          className="mt-3 inline-flex min-h-9 items-center rounded-md border border-gray-300 px-3 text-sm font-medium text-blue-700 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-blue-600 pointer-coarse:min-h-11"
        >
          Visit {sponsor.name}
          <span className="sr-only"> (sponsored, opens in a new tab)</span>
        </a>
      )}
      <p className="!mb-0 !mt-3 text-xs text-gray-600">
        Paid placement. It does not change your results. Equal Housing Opportunity: this advertiser serves all home seekers without discrimination.
      </p>
    </aside>
  )
}
