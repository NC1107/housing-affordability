import type { WorkLocation } from '../types'
import { geocodeAddress } from './geocode'
import { findWorkLocation, loadPlaceIndex, locateZips, nearestWorkLocation } from './housingData'
import { centreMostPoint, classifyWorkInput, matchPlaces } from './workInput'

export interface PlaceOption {
  label: string
  zips: string[]
}

export type WorkResolution =
  | { status: 'cleared' }
  | { status: 'resolved'; location: WorkLocation; matchedAddress?: string }
  | { status: 'choose'; query: string; options: PlaceOption[] }
  | { status: 'error'; message: string }

const fail = (message: string): WorkResolution => ({ status: 'error', message })

const ADDRESS_FALLBACK = 'Try just the city or the ZIP code instead.'

/** Turns whatever was typed into one of our ZIPs. ZIPs and cities resolve from data already shipped to the browser; only a street address leaves it. */
export async function resolveWorkInput(raw: string): Promise<WorkResolution> {
  const input = classifyWorkInput(raw)
  switch (input.kind) {
    case 'empty':
      return { status: 'cleared' }
    case 'invalid':
      return fail(input.message)
    case 'zip': {
      const location = await findWorkLocation(input.zip)
      return location ? { status: 'resolved', location } : fail(`ZIP ${input.zip} is not in our data. Check the code or try the city name.`)
    }
    case 'place':
      return resolvePlace(input.name, input.state, raw.trim())
    case 'address':
      return resolveAddress(input.address)
  }
}

async function resolvePlace(name: string, state: string | null, query: string): Promise<WorkResolution> {
  const index = await loadPlaceIndex()
  if (!index) return fail('Could not load place names. Check your connection, or enter a ZIP code.')
  const matches = matchPlaces(index, name, state)
  if (matches.length === 0) return fail(`We could not find "${query}". Try the city with its state, like "Austin, TX", or a ZIP code.`)
  if (matches.length > 1) return { status: 'choose', query, options: matches.map(({ label, zips }) => ({ label, zips })) }
  return resolvePlaceOption(matches[0])
}

export async function resolvePlaceOption(option: PlaceOption): Promise<WorkResolution> {
  const centre = centreMostPoint(await locateZips(option.zips))
  return centre ? { status: 'resolved', location: centre } : fail(`We could not place ${option.label}. Try a ZIP code.`)
}

async function resolveAddress(address: string): Promise<WorkResolution> {
  const outcome = await geocodeAddress(address)
  if (!outcome.ok) {
    if (outcome.reason === 'no-match') return fail(`We could not find that address. ${ADDRESS_FALLBACK}`)
    if (outcome.reason === 'invalid') return fail(`That does not look like a street address. ${ADDRESS_FALLBACK}`)
    return fail(`Address lookup is not available right now. ${ADDRESS_FALLBACK}`)
  }
  const { zip, lat, lon, matchedAddress } = outcome.result
  const own = zip ? await findWorkLocation(zip) : null
  const location = own ?? (await nearestWorkLocation(lat, lon))
  return location ? { status: 'resolved', location, matchedAddress } : fail(`That address is outside the areas we cover. ${ADDRESS_FALLBACK}`)
}
