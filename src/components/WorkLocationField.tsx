import { useEffect, useId, useRef, useState } from 'react'
import { findWorkLocation } from '../services/housingData'
import { classifyWorkInput } from '../services/workInput'
import { resolvePlaceOption, resolveWorkInput, type PlaceOption, type WorkResolution } from '../services/workLocation'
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

const TIP = 'Filters ZIPs by estimated drive time to work. Enter an address, a city or a ZIP code. Cities and ZIP codes are matched in your browser. A street address is sent to AffordZip and the US Census Geocoder only to find its ZIP, and is never stored or put in a link. You can also pick a ZIP on the map and choose Use as my work location.'

function describe(location: WorkLocation): string {
  return location.name ? `${location.zip} - ${location.name}` : location.zip
}

export default function WorkLocationField({ id, zip, onCommit, onClear, hint, disabled }: WorkLocationFieldProps) {
  const [text, setText] = useState(zip ?? '')
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const [resolved, setResolved] = useState<Resolved | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const firstOptionRef = useRef<HTMLButtonElement>(null)
  const resolvedRef = useRef<Resolved | null>(null)
  resolvedRef.current = resolved
  const latest = useRef(0)
  const statusId = useId()
  const errorId = useId()
  const chooseId = useId()

  // A ZIP set elsewhere (the map, a shared link, a restored session) replaces what was typed and gets its name looked up.
  useEffect(() => {
    if (zip === (resolvedRef.current?.location.zip ?? null)) return
    let cancelled = false
    setPhase({ kind: 'idle' })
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
    if (phase.kind === 'choose') firstOptionRef.current?.focus()
  }, [phase])

  async function accept(resolution: WorkResolution, ticket: number) {
    if (ticket !== latest.current) return
    if (resolution.status === 'cleared') {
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
    setResolved({ location: resolution.location, matchedAddress: resolution.matchedAddress, notice: resolution.notice, typed: text })
    const rejected = await onCommit(resolution.location.zip)
    if (ticket !== latest.current) return
    setPhase(rejected ? { kind: 'error', message: rejected } : { kind: 'idle' })
  }

  async function submit(raw = text) {
    const ticket = ++latest.current
    setPhase({ kind: 'working' })
    await accept(await resolveWorkInput(raw), ticket)
  }

  async function choose(option: PlaceOption) {
    const ticket = ++latest.current
    setPhase({ kind: 'working' })
    await accept(await resolvePlaceOption(option), ticket)
    inputRef.current?.focus()
  }

  function clear() {
    latest.current++
    setText('')
    setPhase({ kind: 'idle' })
    setResolved(null)
    onClear()
    inputRef.current?.focus()
  }

  const working = phase.kind === 'working'
  const error = phase.kind === 'error' ? phase.message : null
  const typedKind = classifyWorkInput(text).kind
  const showResolved = resolved && phase.kind !== 'choose' && phase.kind !== 'working'
  const answersText = phase.kind === 'idle' && resolved?.typed === text
  const showMatch = resolved?.matchedAddress && answersText
  const showNotice = resolved?.notice && answersText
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
            inputMode="text"
            enterKeyHint="go"
            autoComplete="off"
            autoCapitalize="words"
            spellCheck={false}
            maxLength={120}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              if (phase.kind !== 'idle') setPhase({ kind: 'idle' })
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              e.preventDefault()
              void submit()
            }}
            onBlur={() => {
              if (classifyWorkInput(text).kind === 'zip' && text.trim().slice(0, 5) !== resolved?.location.zip) void submit()
            }}
            placeholder="Address, city or ZIP"
            disabled={disabled}
            aria-invalid={error !== null}
            aria-describedby={describedBy}
            aria-busy={working}
            className={`${FIELD_CLASS} pr-10 disabled:cursor-not-allowed disabled:opacity-50 ${error ? 'border-red-400' : ''}`}
          />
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
          onClick={() => void submit()}
          disabled={disabled || working || typedKind === 'empty'}
          className="ctl whitespace-nowrap rounded-lg bg-blue-600 px-4 text-sm font-medium text-on-accent transition-colors hover:bg-accent-hover active:bg-accent-active disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-600"
        >
          {working ? 'Finding' : 'Set'}
        </button>
      </div>

      {phase.kind === 'choose' && (
        <div role="group" aria-labelledby={chooseId} data-testid="work-location-choices" className="mt-2">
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
      {showResolved && (
        <p id={statusId} role="status" data-testid="work-location-using" className="mt-1 text-xs text-gray-700">
          {error ? 'Still using' : 'Using'} {describe(resolved.location)}
          {showMatch && <span className="block break-words text-gray-600">Matched {resolved.matchedAddress}</span>}
          {showNotice && <span data-testid="work-location-notice" className="block text-gray-600">{resolved.notice}</span>}
        </p>
      )}
      {!error && !showResolved && phase.kind !== 'choose' && hint && <p className="mt-1 text-xs text-gray-600">{hint}</p>}
    </div>
  )
}
