/** The part of the view that Back and Forward move between. Map pans and slider moves are deliberately not part of it. */
export interface NavSnapshot {
  state: string | null
  zip: string | null
  areaTab: string
  sheetTab: string
}

interface NavEntry {
  snap: NavSnapshot
  /** The entry was pushed by opening a ZIP card from a view without one, so Back closes the card. */
  opener: boolean
}

const KEY = 'affordzip'

export function sameSnapshot(a: NavSnapshot, b: NavSnapshot): boolean {
  return a.state === b.state && a.zip === b.zip && a.areaTab === b.areaTab && a.sheetTab === b.sheetTab
}

export function toHistoryState(snap: NavSnapshot, opener: boolean): Record<string, NavEntry> {
  return { [KEY]: { snap, opener } }
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

/** Entry state can be anything a script or an older visit left behind, so only a well-formed entry is trusted. */
export function readNavEntry(value: unknown): NavEntry | null {
  const entry = value && typeof value === 'object' ? (value as Record<string, unknown>)[KEY] : null
  if (!entry || typeof entry !== 'object') return null
  const { snap, opener } = entry as Record<string, unknown>
  if (!snap || typeof snap !== 'object' || typeof opener !== 'boolean') return null
  const { state, zip, areaTab, sheetTab } = snap as Record<string, unknown>
  if (!isNullableString(state) || !isNullableString(zip) || typeof areaTab !== 'string' || typeof sheetTab !== 'string') return null
  return { snap: { state, zip, areaTab, sheetTab }, opener }
}

/** Whether Back from the entry now showing lands on a view without the open ZIP card. */
export function backClosesCard(entryState: unknown): boolean {
  return readNavEntry(entryState)?.opener === true
}
