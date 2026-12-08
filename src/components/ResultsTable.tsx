import type { AffordabilityInputs, AffordabilityTier, HousingDataEntry, StateAffordability, Tenure } from '../types'
import { StateFullTable, ZipFullTable } from './FullViewTables'
import ZipList from './panels/ZipList'
import StateRankingTable from './StateRankingTable'

export type ResultsListing =
  | { kind: 'states'; states: StateAffordability[]; tenure: Tenure; onStateClick: (stateCode: string) => void }
  | {
      kind: 'zips'
      entries: HousingDataEntry[]
      /** Rows counted in labels: the entries without a pinned ZIP that is outside the area in view. */
      count: number
      tierByZip: ReadonlyMap<string, AffordabilityTier>
      highlightedZip: string | null
      commuteTimes: Record<string, number> | null
      /** The drive times are rush hour estimates, not free-flow times. */
      rushHour: boolean
      onZipClick: (lat: number, lon: number, zip: string) => void
      hasIncome: boolean
      tenure: Tenure
      /** The visitor's current ZIP, shown first in the list and table when it is in the data. */
      pinnedZip: string | null
    }

export function listingCount(listing: ResultsListing): number {
  return listing.kind === 'states' ? listing.states.length : listing.count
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

export default function ResultsTable({ listing, full }: { listing: ResultsListing; full?: FullViewProps }) {
  if (full) {
    return listing.kind === 'states' ? (
      <StateFullTable states={listing.states} onStateClick={listing.onStateClick} onPick={full.onPick} />
    ) : (
      <ZipFullTable
        entries={listing.entries}
        tierByZip={listing.tierByZip}
        affordability={full.affordability}
        commuteTimes={listing.commuteTimes}
        rushHour={listing.rushHour}
        onZipClick={listing.onZipClick}
        onPick={full.onPick}
        pinnedZip={listing.pinnedZip}
      />
    )
  }
  if (listing.kind === 'states') {
    return <StateRankingTable states={listing.states} tenure={listing.tenure} onStateClick={listing.onStateClick} />
  }
  return (
    <ZipList
      entries={listing.entries}
      tierByZip={listing.tierByZip}
      hasIncome={listing.hasIncome}
      tenure={listing.tenure}
      onZipClick={listing.onZipClick}
      highlightedZip={listing.highlightedZip}
      commuteTimes={listing.commuteTimes}
      rushHour={listing.rushHour}
      pinnedZip={listing.pinnedZip}
    />
  )
}
