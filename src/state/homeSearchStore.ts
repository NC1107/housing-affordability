import { useSyncExternalStore } from 'react'
import { NO_FILTERS, type HomeSearchFilters } from '../services/listingLinks'

export type SearchCriteria = Omit<HomeSearchFilters, 'zip'>

export interface SearchState {
  criteria: SearchCriteria
  /** Null until the visitor edits it, so an untouched max price keeps following each ZIP's affordable price. */
  maxPriceText: string | null
  minPriceText: string
  moreOpen: boolean
}

const INITIAL: SearchState = { criteria: NO_FILTERS, minPriceText: '', maxPriceText: null, moreOpen: false }

// Module state lives for the page session only: never written to storage or the URL, so filters stay out of share links.
let state: SearchState = INITIAL
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

export function updateSearch(patch: Partial<SearchState>): void {
  state = { ...state, ...patch }
  emit()
}

export function updateCriteria(patch: Partial<SearchCriteria>): void {
  updateSearch({ criteria: { ...state.criteria, ...patch } })
}

export function resetSearch(): void {
  updateSearch({ criteria: NO_FILTERS, maxPriceText: null, minPriceText: '' })
}

export function resetSearchStoreForTests(): void {
  state = INITIAL
  emit()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSearchState(): SearchState {
  return useSyncExternalStore(subscribe, () => state, () => INITIAL)
}
