import type { AffordabilityInputs, AffordabilityTier, HousingDataEntry, StateAffordability, Tenure } from '../types'
import { StateFullTable, ZipFullTable } from './FullViewTables'
import HousingTable from './HousingTable'
import StateRankingTable from './StateRankingTable'

export type ResultsListing =
  | { kind: 'states'; states: StateAffordability[]; tenure: Tenure; onStateClick: (stateCode: string) => void }
  | {
      kind: 'zips'
      entries: HousingDataEntry[]
      tierByZip: ReadonlyMap<string, AffordabilityTier>
      highlightedZip: string | null
      commuteTimes: Record<string, number> | null
      onZipClick: (lat: number, lon: number, zip: string) => void
    }

export function listingCount(listing: ResultsListing): number {
  return listing.kind === 'states' ? listing.states.length : listing.entries.length
}

export function listingNoun(listing: ResultsListing): string {
  const count = listingCount(listing)
  return listing.kind === 'states' ? `state${count === 1 ? '' : 's'}` : `ZIP${count === 1 ? '' : 's'}`
}

interface FullViewProps {
  affordability: AffordabilityInputs
  /** Called after a row opens its place on the map, so the full view can close. */
  onPick: () => void
}

export default function ResultsTable({ listing, heightClass, full }: { listing: ResultsListing; heightClass?: string; full?: FullViewProps }) {
  if (full) {
    return listing.kind === 'states' ? (
      <StateFullTable states={listing.states} onStateClick={listing.onStateClick} onPick={full.onPick} />
    ) : (
      <ZipFullTable
        entries={listing.entries}
        tierByZip={listing.tierByZip}
        affordability={full.affordability}
        commuteTimes={listing.commuteTimes}
        onZipClick={listing.onZipClick}
        onPick={full.onPick}
      />
    )
  }
  if (listing.kind === 'states') {
    return <StateRankingTable states={listing.states} tenure={listing.tenure} onStateClick={listing.onStateClick} heightClass={heightClass} />
  }
  return (
    <HousingTable
      entries={listing.entries}
      tierByZip={listing.tierByZip}
      onZipClick={listing.onZipClick}
      highlightedZip={listing.highlightedZip}
      commuteTimes={listing.commuteTimes}
      heightClass={heightClass}
    />
  )
}
