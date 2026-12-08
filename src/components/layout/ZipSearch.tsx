import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { STATE_CODES } from '../../services/tax'
import type { SearchEntry } from '../../types'

const MAX_RESULTS = 7

interface Place {
  city: string
  state: string
}

function placeOf(entry: SearchEntry): Place {
  const name = (entry.name ?? '').toLowerCase()
  const comma = name.lastIndexOf(',')
  return { city: (comma === -1 ? name : name.slice(0, comma)).trim(), state: (entry.state ?? '').toLowerCase() }
}

/** Splits "Columbus OH" and "Columbus, OH" into the name and the state it names, when the last word is a state code. */
function splitQuery(text: string): { name: string; state: string | null } {
  const cleaned = text.replace(/,/g, ' ').replace(/\s+/g, ' ').trim()
  const words = cleaned.split(' ')
  const last = words[words.length - 1]
  if (words.length > 1 && /^[a-z]{2}$/.test(last) && (STATE_CODES as readonly string[]).includes(last.toUpperCase())) {
    return { name: words.slice(0, -1).join(' '), state: last }
  }
  return { name: cleaned, state: null }
}

function matchRank(city: string, query: string): number {
  if (city === query) return 0
  if (city.startsWith(query)) return 1
  if (city.split(' ').some((word) => word.startsWith(query))) return 2
  return city.includes(query) ? 3 : -1
}

/**
 * ZIP codes by prefix, or places by name: exact names first, then prefixes, and within each the places with
 * the most ZIPs, since the data has no population. "Columbus OH" and "Columbus, OH" both narrow to the state.
 */
export function searchZips(entries: readonly SearchEntry[], query: string): SearchEntry[] {
  const text = query.trim().toLowerCase()
  if (!text) return []
  if (/^\d+$/.test(text)) return entries.filter((entry) => entry.zip.startsWith(text)).slice(0, MAX_RESULTS)

  const { name, state } = splitQuery(text)
  if (!name) return []
  const zipsPerPlace = new Map<string, number>()
  const hits: { entry: SearchEntry; rank: number; key: string }[] = []
  for (const entry of entries) {
    const place = placeOf(entry)
    const key = `${place.city}|${place.state}`
    zipsPerPlace.set(key, (zipsPerPlace.get(key) ?? 0) + 1)
    if (state && place.state !== state) continue
    const rank = matchRank(place.city, name)
    if (rank !== -1) hits.push({ entry, rank, key })
  }
  hits.sort((a, b) => a.rank - b.rank || (zipsPerPlace.get(b.key) ?? 0) - (zipsPerPlace.get(a.key) ?? 0) || a.key.localeCompare(b.key) || a.entry.zip.localeCompare(b.entry.zip))
  // One row per place keeps the list to distinct towns; each opens the place's first ZIP.
  const seen = new Set<string>()
  const rows: SearchEntry[] = []
  for (const hit of hits) {
    if (seen.has(hit.key)) continue
    seen.add(hit.key)
    rows.push(hit.entry)
    if (rows.length === MAX_RESULTS) break
  }
  return rows
}

interface ZipSearchProps {
  /** Null while the place index is still loading. */
  entries: readonly SearchEntry[] | null
  /** Called when the box is first used, so the index downloads only for visitors who search. */
  onActivate: () => void
  onPick: (entry: SearchEntry) => void
  className?: string
}

const NO_ENTRIES: readonly SearchEntry[] = []

/** A combobox that jumps to any ZIP by code or place name. */
export default function ZipSearch({ entries, onActivate, onPick, className = '' }: ZipSearchProps) {
  const id = useId()
  const listId = `${id}-list`
  const inputRef = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const results = useMemo(() => searchZips(entries ?? NO_ENTRIES, text), [entries, text])
  const showList = open && results.length > 0
  const loading = open && entries === null && text.trim().length > 0
  const noMatch = open && text.trim().length >= 3 && entries !== null && entries.length > 0 && results.length === 0

  function pick(entry: SearchEntry) {
    onPick(entry)
    setText('')
    setOpen(false)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' && results.length) {
      event.preventDefault()
      setOpen(true)
      setActive((i) => (i + 1) % results.length)
    } else if (event.key === 'ArrowUp' && results.length) {
      event.preventDefault()
      setActive((i) => (i - 1 + results.length) % results.length)
    } else if (event.key === 'Enter') {
      const exact = results.find((r) => r.zip === text.trim())
      const entry = showList ? results[active] : exact
      if (entry) {
        event.preventDefault()
        pick(entry)
      }
    } else if (event.key === 'Escape' && (open || text)) {
      event.stopPropagation()
      setOpen(false)
      if (!showList) setText('')
    }
  }

  return (
    <div className={`relative ${className}`}>
      <label htmlFor={`${id}-input`} className="sr-only">
        Jump to a ZIP
      </label>
      <svg className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-gray-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input
        ref={inputRef}
        id={`${id}-input`}
        type="text"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList ? `${id}-opt-${active}` : undefined}
        autoComplete="off"
        inputMode="search"
        placeholder="Jump to a ZIP or place"
        value={text}
        onChange={(e) => {
          onActivate()
          setText(e.target.value)
          setOpen(true)
          setActive(0)
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
        onFocus={() => {
          onActivate()
          setOpen(true)
        }}
        className="ctl w-full min-w-0 rounded-lg border border-edge bg-white pl-8 pr-2 text-sm text-gray-900 placeholder:text-gray-500"
      />
      <ul
        id={listId}
        role="listbox"
        aria-label="Matching ZIPs"
        hidden={!showList}
        className="absolute left-0 top-full z-50 mt-1 max-h-72 w-72 max-w-[calc(100vw-1.5rem)] overflow-auto rounded-lg border border-gray-500 bg-white py-1 shadow-lg max-sm:fixed max-sm:inset-x-3 max-sm:top-[calc(var(--topbar-height)+0.25rem)] max-sm:w-auto max-sm:max-w-none"
      >
        {results.map((entry, i) => (
          <li
            key={entry.zip}
            id={`${id}-opt-${i}`}
            role="option"
            aria-selected={i === active}
            onMouseDown={(e) => {
              e.preventDefault()
              pick(entry)
            }}
            className={`flex min-h-9 cursor-pointer items-center gap-2 px-3 py-1.5 text-sm pointer-coarse:min-h-11 ${i === active ? 'bg-blue-50 text-blue-900' : 'text-gray-800'}`}
          >
            <span className="font-mono font-semibold">{entry.zip}</span>
            <span className="min-w-0 truncate text-gray-700">{entry.name ?? entry.state}</span>
          </li>
        ))}
      </ul>
      <p role="status" className={noMatch || loading ? 'absolute left-0 top-full z-50 mt-1 rounded-lg border border-gray-500 bg-white px-3 py-2 text-sm text-gray-700 shadow-lg' : 'sr-only'}>
        {loading ? 'Loading places...' : noMatch ? `No ZIP matches "${text.trim()}".` : showList ? `${results.length} matching ${results.length === 1 ? 'ZIP' : 'ZIPs'}` : ''}
      </p>
    </div>
  )
}
