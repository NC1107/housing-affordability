import { useEffect, useId, useState } from 'react'
import { findWorkLocation } from '../services/housingData'
import { FIELD_CLASS } from './form/fields'

interface ZipFieldProps {
  id: string
  label: string
  hint?: string
  value: string | null
  onCommit: (zip: string | null) => void
}

/** A ZIP the visitor types; it is kept only once it exists in the housing data. */
export default function ZipField({ id, label, hint, value, onCommit }: ZipFieldProps) {
  const [text, setText] = useState(value ?? '')
  const [error, setError] = useState<string | null>(null)
  const messageId = useId()

  useEffect(() => {
    setText(value ?? '')
  }, [value])

  async function commit(raw: string) {
    if (raw === '') {
      setError(null)
      onCommit(null)
      return
    }
    if (!/^\d{5}$/.test(raw)) {
      setError('Enter a 5-digit ZIP code.')
      return
    }
    const known = await findWorkLocation(raw)
    if (!known) {
      setError(`ZIP ${raw} is not in our data.`)
      return
    }
    setError(null)
    onCommit(raw)
  }

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-gray-700">
        {label} <span className="font-normal text-gray-500">(optional)</span>
      </label>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="postal-code"
        maxLength={5}
        value={text}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '')
          setText(digits)
          setError(null)
          if (digits.length === 5 || digits === '') void commit(digits)
        }}
        placeholder="e.g. 43207"
        aria-invalid={error !== null}
        aria-describedby={messageId}
        className={`${FIELD_CLASS} ${error ? 'border-red-400' : ''}`}
      />
      <p id={messageId} role={error ? 'alert' : undefined} className={`mt-0.5 text-xs ${error ? 'text-red-700' : 'text-gray-500'}`}>
        {error ?? hint}
      </p>
    </div>
  )
}
