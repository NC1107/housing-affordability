import { useEffect, useId, useState } from 'react'
import type { WorkLocation } from '../types'
import { FIELD_CLASS } from './form/fields'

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
      <label htmlFor="work-zip" className="mb-1 block text-sm font-medium text-gray-700">
        Work ZIP code <span className="font-normal text-gray-500">(optional)</span>
      </label>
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
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 md:p-0.5"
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
          className="whitespace-nowrap rounded-lg border border-blue-600 bg-white px-4 py-2 text-sm font-medium text-blue-700 transition-colors hover:bg-blue-50 active:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Set
        </button>
      </div>
      {error ? (
        <p id={messageId} role="alert" className="mt-1 text-xs text-red-600">{error}</p>
      ) : (
        <p id={messageId} className="mt-1 text-xs text-gray-500">
          {workLocation
            ? `Work ZIP ${workLocation.zip}${workLocation.name ? `, ${workLocation.name}` : ''}. You can also click a ZIP on the map.`
            : 'Filter by drive time to work, or click a ZIP on the map to set it.'}
        </p>
      )}
    </div>
  )
}
