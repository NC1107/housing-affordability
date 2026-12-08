import { useEffect, useState } from 'react'
import type { WorkLocation } from '../types'

interface SearchBarProps {
  workLocation: WorkLocation | null
  onWorkZipSubmit: (zip: string) => Promise<string | null>
  onWorkZipClear: () => void
  onIncomeSearch: () => void
  canSearch: boolean
  disabled?: boolean
}

export default function SearchBar({
  workLocation,
  onWorkZipSubmit,
  onWorkZipClear,
  onIncomeSearch,
  canSearch,
  disabled,
}: SearchBarProps) {
  const [value, setValue] = useState(workLocation?.zip ?? '')
  const [error, setError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)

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
    <div className="space-y-3">
      <div>
        <label htmlFor="work-zip" className="block text-sm font-medium text-gray-700 mb-1">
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
              aria-describedby={error ? 'work-zip-error' : 'work-zip-hint'}
              className="w-full px-3 py-2 pr-8 border border-gray-300 rounded-lg text-sm
                         focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
                         disabled:opacity-50 disabled:cursor-not-allowed"
            />
            {value && !disabled && (
              <button
                onClick={clear}
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600
                           p-1.5 md:p-0.5 rounded-full hover:bg-gray-100 transition-colors"
                aria-label="Clear work ZIP"
              >
                <svg className="w-4 h-4" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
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
            className="px-4 py-2 text-sm font-medium rounded-lg border border-blue-600 text-blue-700 bg-white
                       hover:bg-blue-50 active:bg-blue-100 disabled:opacity-50 disabled:cursor-not-allowed
                       transition-colors whitespace-nowrap"
          >
            Set
          </button>
        </div>
        {error ? (
          <p id="work-zip-error" role="alert" className="mt-1 text-xs text-red-600">{error}</p>
        ) : (
          <p id="work-zip-hint" className="mt-1 text-xs text-gray-500">
            {workLocation
              ? `Work ZIP ${workLocation.zip}${workLocation.name ? `, ${workLocation.name}` : ''}. You can also click a ZIP on the map.`
              : 'Filter by drive time to work, or click a ZIP on the map to set it.'}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onIncomeSearch}
        disabled={disabled || !canSearch}
        className="w-full px-4 py-2 text-white text-sm font-medium rounded-lg transition-colors
                   bg-green-600 hover:bg-green-700 active:bg-green-800
                   disabled:opacity-50 disabled:cursor-not-allowed"
      >
        Search by Income
      </button>
    </div>
  )
}
