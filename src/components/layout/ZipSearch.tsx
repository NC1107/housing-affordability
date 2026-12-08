import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { SearchEntry } from '../../types'

const MAX_RESULTS = 8

export function searchZips(entries: readonly SearchEntry[], query: string): SearchEntry[] {
  const text = query.trim().toLowerCase()
  if (!text) return []
  const results: SearchEntry[] = []
  const digits = /^\d+$/.test(text)
  for (const entry of entries) {
    const hit = digits ? entry.zip.startsWith(text) : (entry.name ?? '').toLowerCase().includes(text)
    if (hit) results.push(entry)
    if (results.length === MAX_RESULTS) break
  }
  return results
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
        className="ctl w-full min-w-0 rounded-lg border border-gray-300 bg-white pl-8 pr-2 text-sm text-gray-900 placeholder:text-gray-500"
      />
      <ul
        id={listId}
        role="listbox"
        aria-label="Matching ZIPs"
        hidden={!showList}
        className="absolute left-0 top-full z-50 mt-1 max-h-72 w-72 max-w-[calc(100vw-1.5rem)] overflow-auto rounded-lg border border-gray-300 bg-white py-1 shadow-lg"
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
            className={`flex min-h-9 cursor-pointer items-baseline gap-2 px-3 py-1.5 text-sm pointer-coarse:min-h-11 ${i === active ? 'bg-blue-50 text-blue-900' : 'text-gray-800'}`}
          >
            <span className="font-mono font-semibold">{entry.zip}</span>
            <span className="min-w-0 truncate text-gray-600">{entry.name ?? entry.state}</span>
          </li>
        ))}
      </ul>
      <p role="status" className={noMatch || loading ? 'absolute left-0 top-full z-50 mt-1 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-lg' : 'sr-only'}>
        {loading ? 'Loading places...' : noMatch ? `No ZIP matches "${text.trim()}".` : ''}
      </p>
    </div>
  )
}
