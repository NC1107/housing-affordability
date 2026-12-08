/**
 * The visitor's inputs, kept as the same fragment a share link carries, in this tab's sessionStorage only.
 * The guides are separate pages, so without this a link from a guide to the map would load the map
 * with none of the cash, debts, rent or work ZIP the visitor had entered.
 */
export const SESSION_INPUTS_KEY = 'affordzip:session-inputs'

type SessionStore = Pick<Storage, 'getItem' | 'setItem'>

/** What a guide link sets about the page it is on; everything else keeps the visitor's own value. */
const LINK_OVERRIDES = ['inc', 'fil', 'view', 'state', 'zip'] as const

export function saveSessionInputs(storage: SessionStore | null, fragment: string): void {
  try {
    storage?.setItem(SESSION_INPUTS_KEY, fragment)
  } catch {
    // Storage can refuse writes; the link then simply carries only what the guide sets.
  }
}

export function readSessionInputs(storage: Pick<Storage, 'getItem'> | null): string | null {
  try {
    return storage?.getItem(SESSION_INPUTS_KEY) ?? null
  } catch {
    return null
  }
}

/**
 * Merges a guide's map link with the stored inputs, so following it keeps cash, debts, rent and the work ZIP.
 * The state a guide names is the state to look at, not where the visitor lives, so it only fills in a missing residence state.
 */
export function mergeToolFragment(linkFragment: string, stored: string | null): string {
  if (!stored) return linkFragment
  const link = new URLSearchParams(linkFragment)
  const merged = new URLSearchParams(stored)
  for (const key of LINK_OVERRIDES) {
    const value = link.get(key)
    if (value !== null) merged.set(key, value)
  }
  const residence = link.get('fst')
  if (residence !== null && !merged.has('fst')) merged.set('fst', residence)
  // The stored zip describes where the visitor last was, which the link replaces with the state view.
  if (!link.has('zip')) merged.delete('zip')
  return merged.toString()
}

/** Rewrites a "/#fragment" href with the stored inputs; other hrefs are returned unchanged. */
export function mergeToolHref(href: string, stored: string | null): string {
  if (!href.startsWith('/#')) return href
  return `/#${mergeToolFragment(href.slice(2), stored)}`
}
