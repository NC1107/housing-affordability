import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useWorkSuggestions, type WorkSuggestion } from '../hooks/useWorkSuggestions'
import { findWorkLocation } from '../services/housingData'
import { classifyWorkInput } from '../services/workInput'
import { resolvePlaceOption, resolveStreetSuggestion, resolveWorkInput, type PlaceOption, type WorkContext, type WorkResolution } from '../services/workLocation'
import type { WorkLocation } from '../types'
import { FIELD_CLASS } from './form/fields'
import InfoTip from './InfoTip'

interface WorkLocationFieldProps {
  id: string
  /** The ZIP in use. Only this ever leaves the field; what was typed stays here. */
  zip: string | null
  /** Returns an error to show, or nothing when the ZIP was accepted. */
  onCommit: (zip: string) => Promise<string | null | void> | string | null | void
  onClear: () => void
  hint?: string
  disabled?: boolean
  /** Who is typing, so a name shared by several places lists the likeliest first. */
  context?: WorkContext
}

type Phase =
  | { kind: 'idle' }
  | { kind: 'working' }
  | { kind: 'error'; message: string }
  | { kind: 'choose'; query: string; options: PlaceOption[] }

interface Resolved {
  location: WorkLocation
  matchedAddress?: string
  /** Why a typed address resolved to its ZIP or city instead of the street. */
  notice?: string
  /** What was in the field when this was chosen, so the match is shown only beside the text it answers. */
  typed?: string
}

const TIP = 'Filters ZIPs by estimated drive time to work. Enter an address, a city or a ZIP code. Cities and ZIP codes are matched in your browser. A street address, including the part you have typed so far, is sent to AffordZip and on to the US Census Geocoder and Photon (OpenStreetMap data) only to find its ZIP, and is never put in a link. We do not store or log it, but Cloudflare request logs and its cache can hold it for up to a week, as the privacy page explains. You can also pick a ZIP on the map and choose Use as my work location.'

const squash = (text: string) => text.replace(/\s+/g, ' ').trim()

function describe(location: WorkLocation): string {
  return location.name ? `${location.zip} - ${location.name}` : location.zip
}

export default function WorkLocationField({ id, zip, onCommit, onClear, hint, disabled, context }: WorkLocationFieldProps) {
  const [text, setText] = useState(zip ?? '')
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const [resolved, setResolved] = useState<Resolved | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const firstOptionRef = useRef<HTMLButtonElement>(null)
  const choicesRef = useRef<HTMLDivElement>(null)
  const resolvedRef = useRef<Resolved | null>(null)
  resolvedRef.current = resolved
  const latest = useRef(0)
  // What was last sent, what is still being worked on, and what last succeeded, so one piece of text is looked up once.
  const submitted = useRef<string | null>(null)
  const inFlight = useRef<string | null>(null)
  const succeeded = useRef<string | null>(null)
  const contextRef = useRef(context)
  contextRef.current = context
  // What is being typed drives the suggestions; null once a choice or a submit has settled the text.
  const [query, setQuery] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [activeLabel, setActiveLabel] = useState<string | null>(null)
  const suggestions = useWorkSuggestions(query, context)
  const listId = useId()
  const statusId = useId()
  const errorId = useId()
  const chooseId = useId()

  // A ZIP set elsewhere (the map, a shared link, a restored session) replaces what was typed and gets its name looked up.
  useEffect(() => {
    if (zip === (resolvedRef.current?.location.zip ?? null)) return
    let cancelled = false
    setPhase({ kind: 'idle' })
    submitted.current = zip
    succeeded.current = zip
    if (zip === null) {
      setText('')
      setResolved(null)
      return
    }
    setText(zip)
    setResolved({ location: { zip, lat: 0, lon: 0, state: null } })
    void findWorkLocation(zip).then((location) => {
      if (!cancelled && location) setResolved({ location })
    })
    return () => {
      cancelled = true
    }
  }, [zip])

  useEffect(() => {
    if (phase.kind !== 'choose') return
    firstOptionRef.current?.focus({ preventScroll: true })
    // Scroll the choices up beside the field: the sheet on a phone extends below the screen, and a pinned card covers the foot of the sidebar.
    choicesRef.current?.scrollIntoView({ block: 'start' })
  }, [phase])

  async function accept(resolution: WorkResolution, ticket: number, typed = text) {
    if (ticket !== latest.current) return
    if (resolution.status === 'cleared') {
      succeeded.current = null
      setPhase({ kind: 'idle' })
      setResolved(null)
      onClear()
      return
    }
    if (resolution.status === 'error') {
      setPhase({ kind: 'error', message: resolution.message })
      return
    }
    if (resolution.status === 'choose') {
      setPhase({ kind: 'choose', query: resolution.query, options: resolution.options })
      return
    }
    setResolved({ location: resolution.location, matchedAddress: resolution.matchedAddress, notice: resolution.notice, typed })
    const rejected = await onCommit(resolution.location.zip)
    if (ticket !== latest.current) return
    if (!rejected) succeeded.current = squash(typed)
    setPhase(rejected ? { kind: 'error', message: rejected } : { kind: 'idle' })
  }

  /** A blur only submits text that has not been sent; Set and Enter also skip text that is in flight or already answered. */
  async function submit(origin: 'blur' | 'explicit', raw = text) {
    const key = squash(raw)
    closeSuggestions()
    if (inFlight.current === key) return
    if (origin === 'blur' ? submitted.current === key : succeeded.current === key) return
    submitted.current = key
    inFlight.current = key
    const ticket = ++latest.current
    setPhase({ kind: 'working' })
    try {
      await accept(await resolveWorkInput(raw, contextRef.current), ticket)
    } finally {
      if (inFlight.current === key) inFlight.current = null
    }
  }

  function closeSuggestions() {
    setQuery(null)
    setOpen(false)
    setActiveLabel(null)
  }

  async function pick(suggestion: WorkSuggestion) {
    closeSuggestions()
    setText(suggestion.label)
    submitted.current = squash(suggestion.label)
    succeeded.current = null
    const ticket = ++latest.current
    setPhase({ kind: 'working' })
    const resolution = suggestion.kind === 'place' ? await resolvePlaceOption(suggestion.place) : await resolveStreetSuggestion(suggestion.street)
    await accept(resolution, ticket, suggestion.label)
    inputRef.current?.focus()
  }

  function onInputKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    const count = suggestions.length
    const at = suggestions.findIndex((item) => item.label === activeLabel)
    const move = (to: number) => {
      e.preventDefault()
      setOpen(true)
      setActiveLabel(suggestions[(to + count) % count].label)
    }
    if (e.key === 'ArrowDown' && count > 0) return move(at + 1)
    if (e.key === 'ArrowUp' && count > 0) return move(at < 0 ? count - 1 : at - 1)
    if (e.key === 'Escape' && showList) {
      // The panel and the setup dialog close on Escape too; this press only closes the list.
      e.preventDefault()
      e.stopPropagation()
      setOpen(false)
      setActiveLabel(null)
      return
    }
    if (e.key === 'Tab') return setOpen(false)
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (showList && at >= 0) void pick(suggestions[at])
    else void submit('explicit')
  }

  async function choose(option: PlaceOption) {
    succeeded.current = null
    const ticket = ++latest.current
    setPhase({ kind: 'working' })
    await accept(await resolvePlaceOption(option), ticket)
    inputRef.current?.focus()
  }

  function clear() {
    latest.current++
    submitted.current = null
    succeeded.current = null
    inFlight.current = null
    setText('')
    closeSuggestions()
    setPhase({ kind: 'idle' })
    setResolved(null)
    onClear()
    inputRef.current?.focus()
  }

  const showList = open && suggestions.length > 0
  const optionId = (index: number) => `${listId}-option-${index}`
  const activeIndex = showList ? suggestions.findIndex((item) => item.label === activeLabel) : -1
  const working = phase.kind === 'working'
  const error = phase.kind === 'error' ? phase.message : null
  const typedKind = classifyWorkInput(text).kind
  const showResolved = resolved && phase.kind !== 'choose' && phase.kind !== 'working'
  const answersText = phase.kind === 'idle' && resolved?.typed === text
  const showMatch = resolved?.matchedAddress && answersText && squash(resolved.matchedAddress) !== squash(text)
  const showNotice = resolved?.notice && answersText
  const statusContent = working || showResolved
  const describedBy = [error ? errorId : null, phase.kind === 'choose' ? chooseId : null, showResolved ? statusId : null].filter(Boolean).join(' ') || undefined

  return (
    <div>
      <div className="mb-1 flex items-center gap-1">
        <label htmlFor={id} className="text-xs font-medium text-gray-700">
          Work location <span className="font-normal text-gray-600">(optional)</span>
        </label>
        <InfoTip label="About the work location">{TIP}</InfoTip>
      </div>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <input
            id={id}
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={showList}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeIndex >= 0 ? optionId(activeIndex) : undefined}
            inputMode="text"
            enterKeyHint="go"
            autoComplete="off"
            autoCapitalize="words"
            spellCheck={false}
            maxLength={120}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setQuery(e.target.value)
              setOpen(true)
              setActiveLabel(null)
              if (phase.kind !== 'idle') setPhase({ kind: 'idle' })
            }}
            onKeyDown={onInputKeyDown}
            onBlur={() => {
              setOpen(false)
              if (classifyWorkInput(text).kind === 'zip') void submit('blur')
            }}
            placeholder="Address, city or ZIP"
            disabled={disabled}
            aria-invalid={error !== null}
            aria-describedby={describedBy}
            aria-busy={working}
            className={`${FIELD_CLASS} pr-10 disabled:cursor-not-allowed disabled:opacity-50 ${error ? 'border-red-400' : ''}`}
          />
          <ul
            id={listId}
            role="listbox"
            aria-label="Suggested places"
            hidden={!showList}
            className="absolute left-0 right-0 top-full z-50 mt-1 max-h-64 overflow-auto rounded-lg border border-gray-500 bg-white py-1 shadow-lg"
          >
            {suggestions.map((item, index) => (
              <li
                key={`${item.kind}-${item.label}`}
                id={optionId(index)}
                role="option"
                aria-selected={index === activeIndex}
                onMouseDown={(e) => {
                  e.preventDefault()
                  void pick(item)
                }}
                className={`flex min-h-9 cursor-pointer items-center px-3 py-1.5 text-sm leading-snug pointer-coarse:min-h-11 ${index === activeIndex ? 'bg-blue-50 text-blue-900' : 'text-gray-800'}`}
              >
                <span className="min-w-0 break-words">{item.label}</span>
              </li>
            ))}
          </ul>
          {text && !disabled && (
            <button
              onClick={clear}
              type="button"
              className="touch-target absolute right-0.5 top-1/2 inline-grid -translate-y-1/2 place-items-center rounded-full text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900"
              aria-label="Clear work location"
            >
              <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path
                  fillRule="evenodd"
                  d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          )}
        </div>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void submit('explicit')}
          disabled={disabled || working || typedKind === 'empty'}
          className="ctl whitespace-nowrap rounded-lg bg-blue-600 px-4 text-sm font-medium text-on-accent transition-colors hover:bg-accent-hover active:bg-accent-active disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-600"
        >
          {working ? 'Finding' : 'Set'}
        </button>
      </div>

      {phase.kind === 'choose' && (
        <div ref={choicesRef} role="group" aria-labelledby={chooseId} data-testid="work-location-choices" className="mt-2 scroll-mt-16">
          <p id={chooseId} className="mb-1 text-xs text-gray-700">
            More than one place matches &ldquo;{phase.query}&rdquo;. Choose one.
          </p>
          <ul className="flex flex-wrap gap-2">
            {phase.options.map((option, index) => (
              <li key={option.label}>
                <button
                  ref={index === 0 ? firstOptionRef : undefined}
                  type="button"
                  onClick={() => void choose(option)}
                  className="ctl rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-blue-700 hover:bg-gray-50"
                >
                  {option.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <p id={errorId} role="alert" data-testid="work-location-error" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
      <div aria-live="polite" className="sr-only">
        {showList ? `${suggestions.length} ${suggestions.length === 1 ? 'suggestion' : 'suggestions'} available. Use the up and down arrow keys to review them.` : ''}
      </div>
      <p id={statusId} role="status" data-testid="work-location-using" className={statusContent ? 'mt-1 text-xs text-gray-700' : 'sr-only'}>
        {working && 'Finding that location...'}
        {showResolved && (
          <>
            {error ? 'Still using' : 'Using'} {describe(resolved.location)}
            {showMatch && <span className="block break-words text-gray-600">Matched {resolved.matchedAddress}</span>}
            {showNotice && <span data-testid="work-location-notice" className="block text-gray-600">{resolved.notice}</span>}
          </>
        )}
      </p>
      {!error && !showResolved && phase.kind !== 'choose' && hint && <p className="mt-1 text-xs text-gray-600">{hint}</p>}
    </div>
  )
}
