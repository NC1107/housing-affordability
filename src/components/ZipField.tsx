import { useEffect, useId, useState } from 'react'
import { findWorkLocation } from '../services/housingData'
import { FIELD_CLASS } from './form/fields'
import InfoTip from './InfoTip'

interface ZipFieldProps {
  id: string
  label: string
  hint?: string
  value: string | null
  onCommit: (zip: string | null) => void
  /** The help beside the label; defaults to the one for the current ZIP. */
  tip?: { label: string; text: string }
}

/** A ZIP the visitor types; it is kept only once it exists in the housing data. */
const CURRENT_ZIP_TIP = { label: 'About your current ZIP', text: 'Pinned as a comparison row in the ZIPs list, the Compare tab and the table.' }

export default function ZipField({ id, label, hint, value, onCommit, tip = CURRENT_ZIP_TIP }: ZipFieldProps) {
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
      <div className="mb-1 flex items-center gap-1">
        <label htmlFor={id} className="text-sm font-medium text-gray-800">
          {label} <span className="font-normal text-gray-600">(optional)</span>
        </label>
        <InfoTip label={tip.label}>{tip.text}</InfoTip>
      </div>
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
      <p id={messageId} role={error ? 'alert' : undefined} className={error ? 'mt-0.5 text-xs text-red-700' : 'sr-only'}>
        {error ?? hint}
      </p>
    </div>
  )
}
