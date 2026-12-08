import { useEffect, useId, useState } from 'react'
import type { WorkLocation } from '../types'
import { FIELD_CLASS } from './form/fields'
import InfoTip from './InfoTip'

interface SearchBarProps {
  workLocation: WorkLocation | null
  onWorkZipSubmit: (zip: string) => Promise<string | null>
  onWorkZipClear: () => void
  disabled?: boolean
}

export default function SearchBar({ workLocation, onWorkZipSubmit, onWorkZipClear, disabled }: SearchBarProps) {
  const [value, setValue] = useState(workLocation?.zip ?? '')
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const messageId = useId()

  useEffect(() => {
    setValue(workLocation?.zip ?? '')
  }, [workLocation])

  async function submit() {
    if (!/^\d{5}$/.test(value)) {
      setError('Enter a 5-digit ZIP code.')
      return
    }
    setChecking(true)
    setError(await onWorkZipSubmit(value))
    setChecking(false)
  }

  function clear() {
    setValue('')
    setError(null)
    onWorkZipClear()
  }

  return (
    <div>
      <div className="mb-1 flex items-center gap-1">
        <label htmlFor="work-zip" className="text-sm font-medium text-gray-800">
          Work ZIP code <span className="font-normal text-gray-600">(optional)</span>
        </label>
        <InfoTip label="About the work ZIP">
          {workLocation
            ? `Work ZIP ${workLocation.zip}${workLocation.name ? `, ${workLocation.name}` : ''}. `
            : ''}
          Filters ZIPs by estimated drive time to work. You can also pick a ZIP on the map and choose Use as my work location.
        </InfoTip>
      </div>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <input
            id="work-zip"
            type="text"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={5}
            value={value}
            onChange={(e) => {
              setValue(e.target.value.replace(/\D/g, ''))
              setError(null)
            }}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            placeholder="e.g. 80202"
            disabled={disabled}
            aria-invalid={error !== null}
            aria-describedby={messageId}
            className={`${FIELD_CLASS} pr-8 disabled:cursor-not-allowed disabled:opacity-50`}
          />
          {value && !disabled && (
            <button
              onClick={clear}
              type="button"
              className="touch-target absolute right-0.5 top-1/2 inline-grid -translate-y-1/2 place-items-center rounded-full text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900"
              aria-label="Clear work ZIP"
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
          onClick={submit}
          disabled={disabled || checking || value.length !== 5}
          className="ctl whitespace-nowrap rounded-lg bg-blue-600 px-4 text-sm font-medium text-on-accent transition-colors hover:bg-accent-hover active:bg-accent-active disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-600"
        >
          Set
        </button>
      </div>
      <p id={messageId} role={error ? 'alert' : undefined} className={error ? 'mt-1 text-xs text-red-700' : 'sr-only'}>
        {error ?? 'Optional work ZIP'}
      </p>
    </div>
  )
}
