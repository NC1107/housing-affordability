import { useEffect, useRef, useState } from 'react'
import { suggestStreets, type StreetSuggestion } from '../services/geocode'
import { placeSuggestions, type PlaceOption, type WorkContext } from '../services/workLocation'
import { looksLikeStreet } from '../services/workInput'

export type WorkSuggestion =
  | { kind: 'place'; label: string; place: PlaceOption }
  | { kind: 'street'; label: string; street: StreetSuggestion }

/** Cities come from data already in the browser, so they follow the keys closely; streets cost a request, so they wait for a pause. */
export const PLACE_DELAY_MS = 120
export const STREET_DELAY_MS = 300
const MIN_STREET_QUERY = 4

/**
 * Suggestions for the text being typed. Pass null when nothing is being typed (a pick, a clear, a submit), so no
 * stale lookup lands afterwards. Only text that reads as a street is ever sent to the address service.
 */
export function useWorkSuggestions(query: string | null, context: WorkContext | undefined): WorkSuggestion[] {
  const [suggestions, setSuggestions] = useState<WorkSuggestion[]>([])
  const contextRef = useRef(context)
  contextRef.current = context
  const shownRef = useRef(suggestions)
  shownRef.current = suggestions

  useEffect(() => {
    const text = query?.replace(/\s+/g, ' ').trim() ?? ''
    if (text.length < 2) {
      setSuggestions([])
      return
    }
    let current = true
    const controller = new AbortController()
    const streetSearch = text.length >= MIN_STREET_QUERY && looksLikeStreet(text)
    let places: WorkSuggestion[] = []
    // The list stays up while the next lookups run, so typing does not make it blink; streets are replaced when their answer lands.
    let streets: WorkSuggestion[] = streetSearch ? shownRef.current.filter((item) => item.kind === 'street') : []
    const publish = () => current && setSuggestions([...places, ...streets])

    const placeTimer = setTimeout(async () => {
      const found = await placeSuggestions(text, contextRef.current)
      places = found.map((place) => ({ kind: 'place', label: place.label, place }))
      publish()
    }, PLACE_DELAY_MS)

    const streetTimer = streetSearch
      ? setTimeout(async () => {
          const found = await suggestStreets(text, controller.signal)
          streets = found.map((street) => ({ kind: 'street', label: street.label, street }))
          publish()
        }, STREET_DELAY_MS)
      : null

    return () => {
      current = false
      controller.abort()
      clearTimeout(placeTimer)
      if (streetTimer) clearTimeout(streetTimer)
    }
  }, [query])

  return suggestions
}
