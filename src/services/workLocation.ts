import type { WorkLocation } from '../types'
import { geocodeAddress } from './geocode'
import { findWorkLocation, hasFailedData, loadPlaceIndex, locateZip, locateZips, nearestWorkLocation, retryFailedData, stateCentres } from './housingData'
import { centreMostPoint, classifyWorkInput, isPoBox, matchTypedPlace, preferredOrder, withoutPoBox } from './workInput'

export interface PlaceOption {
  label: string
  zips: string[]
}

export type WorkResolution =
  | { status: 'cleared' }
  | { status: 'resolved'; location: WorkLocation; matchedAddress?: string; notice?: string }
  | { status: 'choose'; query: string; options: PlaceOption[] }
  | { status: 'error'; message: string }

/** What is known about the visitor, used only to put the most likely of several same-named places first. */
export interface WorkContext {
  state: string | null
  zip: string | null
}

const fail = (message: string): WorkResolution => ({ status: 'error', message })

const ADDRESS_FALLBACK = 'Try just the city or the ZIP code instead.'
const OFFLINE_MESSAGE = 'You seem to be offline, so we could not look that up. Reconnect and try again.'
const DATA_FAILED_MESSAGE = 'We could not load the data for that lookup. Check your connection and try again.'
const PO_BOX_MESSAGE = 'A PO box is not a street address. Enter its ZIP code or city instead.'

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false

/** A data file that failed to load looks the same as a place that is not there, so say which it was. */
function connectionProblem(): WorkResolution | null {
  return hasFailedData() ? fail(isOffline() ? OFFLINE_MESSAGE : DATA_FAILED_MESSAGE) : null
}

/** Turns whatever was typed into one of our ZIPs. ZIPs and cities resolve from data already shipped to the browser; only a street address leaves it. */
export async function resolveWorkInput(raw: string, context: WorkContext = { state: null, zip: null }): Promise<WorkResolution> {
  const input = classifyWorkInput(raw)
  switch (input.kind) {
    case 'empty':
      return { status: 'cleared' }
    case 'invalid':
      return fail(input.message)
    case 'zip': {
      await retryFailedData()
      const location = await findWorkLocation(input.zip)
      return location ? { status: 'resolved', location } : connectionProblem() ?? fail(`ZIP ${input.zip} is not in our data. Check the code or try the city name.`)
    }
    case 'place':
      await retryFailedData()
      return resolvePlace(input.name, input.state, raw.trim(), context)
    case 'address':
      return resolveAddress(input.address, context)
  }
}

async function placeOrder(context: WorkContext) {
  const [from, centres] = await Promise.all([locateZip(context.zip), stateCentres()])
  return preferredOrder({ state: context.state, from, centreOf: (state) => centres.get(state) ?? null })
}

async function resolvePlace(name: string, state: string | null, query: string, context: WorkContext): Promise<WorkResolution> {
  const index = await loadPlaceIndex()
  if (!index) return connectionProblem() ?? fail('Could not load place names. Check your connection, or enter a ZIP code.')
  const matches = matchTypedPlace(index, { name, state }, query, await placeOrder(context))
  if (matches.length === 0) return fail(`We could not find "${query}". Try the city with its state, like "Austin, TX", or a ZIP code.`)
  if (matches.length > 1) return { status: 'choose', query, options: matches.map(({ label, zips }) => ({ label, zips })) }
  return resolvePlaceOption(matches[0])
}

export async function resolvePlaceOption(option: PlaceOption): Promise<WorkResolution> {
  await retryFailedData()
  const centre = centreMostPoint(await locateZips(option.zips))
  return centre ? { status: 'resolved', location: centre } : connectionProblem() ?? fail(`We could not place ${option.label}. Try a ZIP code.`)
}

type FallbackReason = 'not-found' | 'unavailable' | 'po-box'

async function resolveAddress(address: string, context: WorkContext): Promise<WorkResolution> {
  await retryFailedData()
  if (isPoBox(address)) return resolvePoBox(address, context)

  const outcome = await geocodeAddress(address)
  if (!outcome.ok) {
    const reason: FallbackReason = outcome.reason === 'no-match' || outcome.reason === 'invalid' ? 'not-found' : 'unavailable'
    const fallback = await resolveAddressTail(address, reason, context)
    if (fallback) return fallback
    if (outcome.reason === 'no-match') return fail(`We could not find that address. ${ADDRESS_FALLBACK}`)
    if (outcome.reason === 'invalid') return fail(`That does not look like a street address. ${ADDRESS_FALLBACK}`)
    if (outcome.reason === 'network') return fail(OFFLINE_MESSAGE)
    return fail(`Address lookup is not available right now. ${ADDRESS_FALLBACK}`)
  }
  const { zip, lat, lon, matchedAddress } = outcome.result
  const own = zip ? await findWorkLocation(zip) : null
  const location = own ?? (await nearestWorkLocation(lat, lon))
  if (!location) return connectionProblem() ?? fail(`That address is outside the areas we cover. ${ADDRESS_FALLBACK}`)
  return { status: 'resolved', location, matchedAddress, notice: own ? undefined : nearestNotice(zip, location.zip) }
}

function nearestNotice(zip: string | null, used: string): string {
  return zip ? `${zip} has no housing data, so this uses the nearest ZIP, ${used}.` : `That address has no ZIP code on record, so this uses the nearest ZIP, ${used}.`
}

async function resolvePoBox(address: string, context: WorkContext): Promise<WorkResolution> {
  const rest = withoutPoBox(address)
  return (rest ? await resolveAddressTail(rest, 'po-box', context) : null) ?? fail(PO_BOX_MESSAGE)
}

const TRAILING_ZIP = /[\s,]+(\d{5})(?:-\d{4})?\s*$/

function noticeFor(reason: FallbackReason, usedZip: boolean): string {
  const used = usedZip ? 'the ZIP code in the address' : 'the city'
  if (reason === 'po-box') return `A PO box is not a street address, so this uses ${used}.`
  if (reason === 'unavailable') return `Address lookup is unavailable, so this uses ${used}.`
  return `Street not found, so this uses ${used}.`
}

// The Census file misses campus, new-build and rural addresses, but the ZIP or the city typed after the street still says where the job is.
async function resolveAddressTail(address: string, reason: FallbackReason, context: WorkContext): Promise<WorkResolution | null> {
  const text = ` ${address}`
  const zip = TRAILING_ZIP.exec(text)?.[1]
  if (zip) {
    const location = await findWorkLocation(zip)
    if (location) return { status: 'resolved', location, notice: noticeFor(reason, true) }
  }
  const parts = text.replace(TRAILING_ZIP, '').split(',').map((part) => part.trim()).filter(Boolean)
  if (parts.length < (reason === 'po-box' ? 1 : 2)) return null
  for (const candidate of [parts.slice(-2).join(', '), parts[parts.length - 1]]) {
    const input = classifyWorkInput(candidate)
    if (input.kind !== 'place') continue
    const resolution = await resolvePlace(input.name, input.state, candidate, context)
    if (resolution.status === 'choose') return resolution
    if (resolution.status === 'resolved') return { ...resolution, notice: noticeFor(reason, false) }
  }
  return null
}
