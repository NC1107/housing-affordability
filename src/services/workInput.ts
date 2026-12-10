import { normalizeAddressText } from '../shared/address'
import type { SearchEntry } from '../types'
import { STATE_NAMES } from '../utils/stateNames'

export const MAX_WORK_INPUT_LENGTH = 120

export type WorkInput =
  | { kind: 'empty' }
  | { kind: 'zip'; zip: string }
  | { kind: 'address'; address: string }
  | { kind: 'place'; name: string; state: string | null }
  | { kind: 'invalid'; message: string }

const ZIP_START = /^\d/
const ZIP_PATTERN = /^\d{5}(-\d{4})?$/
const PLACE_PATTERN = /^[\p{L} .'’-]+$/u
const STATE_BY_NAME = new Map(Object.entries(STATE_NAMES).map(([code, name]) => [name.toLowerCase(), code]))

export const UNREADABLE_MESSAGE = 'Enter an address, a city like "Austin, TX", or a 5-digit ZIP code.'

// A street word only counts after the first word, so "Dr. Phillips" and "St. Louis" stay places; "St" also needs to end the street part.
const STREET_WORD = /\S\s+(?:street|avenue|ave|road|rd|boulevard|blvd|drive|dr|lane|ln|way|parkway|pkwy|highway|hwy|court|ct|place|pl|terrace|trail|circle|cir|plaza)\.?(?![\p{L}\p{N}])/iu
const SAINT_STREET = /\S\s+st\.?(?=\s*(?:,|$)|\s+(?:n|s|e|w|ne|nw|se|sw)\b)/i

/** Text that names a street, with or without a number, as opposed to a city. */
export const looksLikeStreet = (text: string) => (/\d/.test(text) && /\p{L}/u.test(text)) || STREET_WORD.test(text) || SAINT_STREET.test(text)

const PO_BOX = /\b(?:p\.?\s*o\.?\s*box|post\s+office\s+box)\s*#?\s*[\w-]*/i

export const isPoBox = (text: string) => PO_BOX.test(text)

/** The address with the PO box removed, leaving the city, state and ZIP that follow it. */
export const withoutPoBox = (text: string) => text.replace(PO_BOX, '').replace(/^[\s,]+/, '').trim()

export function classifyWorkInput(raw: string): WorkInput {
  const text = normalizeAddressText(raw)
  if (text === '') return { kind: 'empty' }
  if (text.length > MAX_WORK_INPUT_LENGTH) return { kind: 'invalid', message: `Use ${MAX_WORK_INPUT_LENGTH} characters or fewer, or try just the city or ZIP.` }
  if (ZIP_PATTERN.test(text)) return { kind: 'zip', zip: text.slice(0, 5) }
  if (/^\d+$/.test(text)) return { kind: 'invalid', message: 'A ZIP code has 5 digits.' }
  // A digit alongside letters is a street number or a ZIP after the place, and a street word is a street name; only the address lookup can read those.
  if (looksLikeStreet(text)) return { kind: 'address', address: text }
  const place = parsePlace(text)
  return place ? { kind: 'place', ...place } : { kind: 'invalid', message: UNREADABLE_MESSAGE }
}

function parsePlace(text: string): { name: string; state: string | null } | null {
  if (!PLACE_PATTERN.test(text.replace(/,/g, ''))) return null
  const parts = text.split(',').map((part) => part.trim()).filter(Boolean)
  if (parts.length === 0 || parts.length > 2) return null
  if (parts.length === 2) {
    const state = stateCodeOf(parts[1])
    return state ? { name: parts[0], state } : null
  }
  const words = parts[0].split(' ')
  for (const take of [1, 2, 3]) {
    if (words.length <= take) break
    const state = stateCodeOf(words.slice(-take).join(' '))
    if (state) return { name: words.slice(0, -take).join(' '), state }
  }
  return { name: parts[0], state: null }
}

function stateCodeOf(text: string): string | null {
  const upper = text.toUpperCase()
  if (/^[A-Z]{2}$/.test(upper) && upper in STATE_NAMES) return upper
  return STATE_BY_NAME.get(text.toLowerCase()) ?? null
}

const WORD_FORMS: Record<string, string> = { st: 'saint', mt: 'mount', ft: 'fort' }
const SUFFIXES = / (town|city|municipio|village|borough)$/

/** Folds the spellings people type ("St. Louis", "Mt Vernon") onto the ones the place names use. */
export function normalizePlaceName(name: string): string {
  const words = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[.'’]/g, '')
    .replace(/-/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => WORD_FORMS[word] ?? word)
  return words.join(' ').replace(SUFFIXES, '')
}

export interface PlaceGroup {
  /** The name as the data spells it, such as "Springfield, MA". */
  label: string
  state: string
  zips: string[]
  key: string
}

export type PlaceIndex = Map<string, PlaceGroup[]>

export function buildPlaceIndex(entries: readonly SearchEntry[]): PlaceIndex {
  const groups = new Map<string, PlaceGroup>()
  for (const entry of entries) {
    if (!entry.name || !entry.state) continue
    let group = groups.get(entry.name)
    if (!group) {
      const place = entry.name.replace(/, [A-Z]{2}$/, '')
      group = { label: entry.name, state: entry.state, zips: [], key: normalizePlaceName(place) }
      groups.set(entry.name, group)
    }
    group.zips.push(entry.zip)
  }
  const index: PlaceIndex = new Map()
  for (const group of groups.values()) {
    const bucket = index.get(group.key)
    if (bucket) bucket.push(group)
    else index.set(group.key, [group])
  }
  return index
}

const MAX_PLACE_CHOICES = 8

type PlaceOrder = (a: PlaceGroup, b: PlaceGroup) => number

interface MatchOptions {
  wholeNameOnly?: boolean
  order?: PlaceOrder
}

const bySize: PlaceOrder = (a, b) => b.zips.length - a.zips.length || a.label.localeCompare(b.label)

export interface PlacePreference {
  /** The state the visitor lives in, whose places lead. */
  state: string | null
  /** Where the visitor's current ZIP is, so nearer places come before farther ones. */
  from: { lat: number; lon: number } | null
  /** A rough centre for each state, enough to rank places in different states by distance. */
  centreOf: (state: string) => { lat: number; lon: number } | null
}

/** Own state first, then nearest to the current ZIP, then the biggest places, then alphabetical. */
export function preferredOrder({ state, from, centreOf }: PlacePreference): PlaceOrder {
  const away = (group: PlaceGroup) => {
    const centre = from ? centreOf(group.state) : null
    return from && centre ? distanceScore(from, centre) : Infinity
  }
  return (a, b) => {
    if (state && (a.state === state) !== (b.state === state)) return a.state === state ? -1 : 1
    const nearer = away(a) - away(b)
    return Number.isNaN(nearer) || nearer === 0 ? bySize(a, b) : nearer
  }
}
const MIN_PREFIX_LENGTH = 3

/** Whole-name matches first; a typed prefix such as "Bethes" is only tried when nothing matches whole. Biggest places lead. */
export function matchPlaces(index: PlaceIndex, name: string, state: string | null, { wholeNameOnly = false, order = bySize }: MatchOptions = {}): PlaceGroup[] {
  const key = normalizePlaceName(name)
  if (key === '') return []
  const inState = (groups: PlaceGroup[]) => (state ? groups.filter((group) => group.state === state) : groups)
  const found = [...inState(index.get(key) ?? [])]
  if (found.length === 0 && !wholeNameOnly && key.length >= MIN_PREFIX_LENGTH) {
    for (const [candidate, groups] of index) {
      if (candidate.startsWith(key)) found.push(...inState(groups))
    }
  }
  return found.sort(order).slice(0, MAX_PLACE_CHOICES)
}

/**
 * Matches what was typed against the place index. Without a comma, a trailing state name is only a guess:
 * "Fort Washington" is the town, not "Fort" in Washington, so the whole text is tried as a name first and again if the split finds nothing.
 */
export function matchTypedPlace(index: PlaceIndex, place: { name: string; state: string | null }, typed: string, order?: PlaceOrder): PlaceGroup[] {
  const text = normalizeAddressText(typed)
  const guessed = place.state !== null && !text.includes(',')
  if (guessed) {
    const whole = matchPlaces(index, text, null, { wholeNameOnly: true, order })
    if (whole.length > 0) return whole
  }
  const split = matchPlaces(index, place.name, place.state, { order })
  return split.length > 0 || !guessed ? split : matchPlaces(index, text, null, { order })
}

const MAX_PLACE_SUGGESTIONS = 4

/**
 * Cities to offer while the text is still being typed, so a half-written name ("Denv", "Denver, C") already lists matches.
 * Text with a street in it gets none: those suggestions come from the address service.
 */
export function suggestPlaces(index: PlaceIndex, typed: string, order?: PlaceOrder): PlaceGroup[] {
  const text = normalizeAddressText(typed)
  if (text.length < 2 || looksLikeStreet(text) || ZIP_START.test(text)) return []
  const place = parsePlace(text)
  if (place) return matchTypedPlace(index, place, text, order).slice(0, MAX_PLACE_SUGGESTIONS)
  const [name, ...rest] = text.split(',')
  const stateStart = rest.join(',').trim().toLowerCase()
  if (!stateStart || !PLACE_PATTERN.test(name)) return []
  const startsState = (group: PlaceGroup) => group.state.toLowerCase().startsWith(stateStart) || (STATE_NAMES[group.state] ?? '').toLowerCase().startsWith(stateStart)
  return matchPlaces(index, name, null, { order })
    .filter(startsState)
    .slice(0, MAX_PLACE_SUGGESTIONS)
}

interface Point {
  zip: string
  lat: number
  lon: number
}

/** Squared distance with longitude scaled by latitude; ordering is all the callers need over a metro-sized spread. */
function distanceScore(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const dx = (a.lon - b.lon) * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180))
  const dy = a.lat - b.lat
  return dx * dx + dy * dy
}

export function nearestPoint<T extends Point>(points: readonly T[], target: { lat: number; lon: number }): T | null {
  let best: T | null = null
  let bestScore = Infinity
  for (const point of points) {
    const score = distanceScore(point, target)
    if (score < bestScore) {
      best = point
      bestScore = score
    }
  }
  return best
}

/** The ZIP closest to the average position of the place's ZIPs, so a spread-out city resolves to its middle rather than an edge. */
export function centreMostPoint<T extends Point>(points: readonly T[]): T | null {
  if (points.length === 0) return null
  const lat = points.reduce((sum, point) => sum + point.lat, 0) / points.length
  const lon = points.reduce((sum, point) => sum + point.lon, 0) / points.length
  return nearestPoint(points, { lat, lon })
}
