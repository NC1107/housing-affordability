export const MIN_ADDRESS_LENGTH = 5
export const MAX_ADDRESS_LENGTH = 120

const ADDRESS_PATTERN = /^[\p{L}\p{N} .,'#()\-/&]+$/u

/** Collapses whitespace and folds the typographic apostrophes phones insert onto the plain one. */
export function normalizeAddressText(raw: string | null): string {
  return (raw ?? '').replace(/[‘’ʼ]/g, "'").replace(/\s+/g, ' ').trim()
}

/** The tidied address, or null when it is not worth sending to a geocoder. Shared so the page and the function agree on what is valid. */
export function cleanAddress(raw: string | null): string | null {
  const text = normalizeAddressText(raw)
  if (text.length < MIN_ADDRESS_LENGTH || text.length > MAX_ADDRESS_LENGTH) return null
  if (!ADDRESS_PATTERN.test(text) || !/\d/.test(text) || !/\p{L}/u.test(text)) return null
  return text
}

export const MIN_STREET_QUERY_LENGTH = 3

/** Like cleanAddress, but a street name alone ("K Street, Washington DC") needs no number. */
export function cleanStreetQuery(raw: string | null): string | null {
  const text = normalizeAddressText(raw)
  if (text.length < MIN_STREET_QUERY_LENGTH || text.length > MAX_ADDRESS_LENGTH) return null
  if (!ADDRESS_PATTERN.test(text) || !/\p{L}/u.test(text)) return null
  return text
}

export interface StreetSuggestion {
  label: string
  lat: number
  lon: number
  /** Only set for a numbered address; a whole street has no single ZIP. */
  zip: string | null
  kind: 'address' | 'street'
}
