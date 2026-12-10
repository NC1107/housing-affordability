import { useId, type ReactNode } from 'react'
import { formatMoneyLive } from '../../utils/liveMoney'
import { boundedNumberParser, useCommittedInput } from '../../hooks/useCommittedInput'
import { formatNumber } from '../../utils/format'
import { parseMoneyField } from '../../utils/parseMoney'

export const FIELD_CLASS = 'ctl w-full rounded-lg border border-edge bg-white px-3 py-1.5 text-sm text-gray-900 placeholder:text-gray-500'

const NO_SPINNER = '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'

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
  hint?: ReactNode
  compact?: boolean
  /** An InfoTip shown beside the label. */
  info?: ReactNode
}

const formatPlain = (value: number) => String(value)

export function NumberField({ label, value, onCommit, min, max, step, fallback, integer, prefix, suffix, hint, compact, info }: NumberFieldProps) {
  const id = useId()
  const { inputProps } = useCommittedInput({
    value,
    parse: boundedNumberParser({ min, max, integer, fallback }),
    format: formatPlain,
    onCommit,
  })

  return (
    <div>
      <div className="mb-1 flex items-center gap-1">
        <label htmlFor={id} className="text-xs font-medium text-gray-700">{label}</label>
        {info}
      </div>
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
      {hint && <div className="mt-0.5 text-xs text-gray-600">{hint}</div>}
    </div>
  )
}

interface MoneyFieldProps {
  label: string
  /** Null means nothing entered. */
  value: number | null
  onCommit: (value: number | null) => void
  placeholder?: string
  hint?: string
  compact?: boolean
  describedBy?: string
  info?: ReactNode
}

/** Whole dollars the visitor types, grouped with thousands separators as they type; k and m suffixes are read when they leave the field. */
export function MoneyField({ label, value, onCommit, placeholder, hint, compact, describedBy, info }: MoneyFieldProps) {
  const id = useId()
  const errorId = `${id}-error`
  const { error, inputProps } = useCommittedInput<number | null>({
    value,
    parse: (text) => parseMoneyField(text, { keptValue: value }),
    format: formatGrouped,
    onCommit,
    delayMs: 700,
    liveFormat: formatMoneyLive,
  })
  const described = [error ? errorId : null, describedBy].filter(Boolean).join(' ') || undefined
  return (
    <div>
      <div className="mb-1 flex items-center gap-1">
        <label htmlFor={id} className="text-xs font-medium text-gray-700">{label}</label>
        {info}
      </div>
      <AffixInput prefix="$">
        <input
          id={id}
          type="text"
          inputMode="numeric"
          placeholder={placeholder}
          aria-describedby={described}
          {...inputProps}
          className={`${FIELD_CLASS} pl-7 ${compact ? 'py-1.5' : ''} ${error ? 'border-red-500' : ''}`}
        />
      </AffixInput>
      {error && <p id={errorId} role="alert" className="mt-0.5 text-xs text-red-700">{error}</p>}
      {hint && <div className="mt-0.5 text-xs text-gray-600">{hint}</div>}
    </div>
  )
}

interface OptionalNumberFieldProps {
  label: string
  value: number | null
  onCommit: (value: number | null) => void
  min: number
  max: number
  suffix?: string
  placeholder?: string
  hint?: string
  info?: ReactNode
}

/** A decimal that may be left empty, which means "use the default". */
export function OptionalNumberField({ label, value, onCommit, min, max, suffix, placeholder, hint, info }: OptionalNumberFieldProps) {
  const id = useId()
  const { inputProps } = useCommittedInput<number | null>({
    value,
    parse: (text) => {
      const parsed = parseFloat(text)
      return { value: Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : null }
    },
    format: (v) => (v === null ? '' : String(v)),
    onCommit,
  })
  return (
    <div>
      <div className="mb-1 flex items-center gap-1">
        <label htmlFor={id} className="text-xs font-medium text-gray-700">{label}</label>
        {info}
      </div>
      <AffixInput suffix={suffix}>
        <input id={id} type="text" inputMode="decimal" placeholder={placeholder} {...inputProps} className={`${FIELD_CLASS} py-1.5 ${suffix ? 'pr-8' : ''}`} />
      </AffixInput>
      {hint && <div className="mt-0.5 text-xs text-gray-600">{hint}</div>}
    </div>
  )
}
