import { useId, type ReactNode } from 'react'
import { boundedNumberParser, useCommittedInput } from '../../hooks/useCommittedInput'
import { formatNumber } from '../../utils/format'

export const FIELD_CLASS = 'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm'

const NO_SPINNER = '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'

export function parseDigits(text: string): number | null {
  const digits = text.replace(/\D/g, '')
  return digits ? parseInt(digits, 10) : null
}

export function formatGrouped(value: number | null): string {
  return value === null ? '' : formatNumber(value)
}

interface AffixInputProps {
  prefix?: string
  suffix?: string
  children: ReactNode
}

export function AffixInput({ prefix, suffix, children }: AffixInputProps) {
  return (
    <div className="relative">
      {prefix && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">{prefix}</span>}
      {children}
      {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">{suffix}</span>}
    </div>
  )
}

interface NumberFieldProps {
  label: string
  value: number
  onCommit: (value: number) => void
  min: number
  max: number
  step: number
  fallback: number
  integer?: boolean
  prefix?: string
  suffix?: string
  hint?: string
  compact?: boolean
}

const formatPlain = (value: number) => String(value)

export function NumberField({ label, value, onCommit, min, max, step, fallback, integer, prefix, suffix, hint, compact }: NumberFieldProps) {
  const id = useId()
  const { inputProps } = useCommittedInput({
    value,
    parse: boundedNumberParser({ min, max, integer, fallback }),
    format: formatPlain,
    onCommit,
  })

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs text-gray-600">{label}</label>
      <AffixInput prefix={prefix} suffix={suffix}>
        <input
          id={id}
          type="number"
          min={min}
          max={max}
          step={step}
          {...inputProps}
          className={`${FIELD_CLASS} ${NO_SPINNER} ${prefix ? 'pl-7' : ''} ${suffix ? 'pr-8' : ''} ${compact ? 'py-1.5' : ''}`}
        />
      </AffixInput>
      {hint && <div className="mt-0.5 text-xs text-gray-500">{hint}</div>}
    </div>
  )
}
