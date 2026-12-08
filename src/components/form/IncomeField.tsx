import { useId } from 'react'
import { useCommittedInput, type ParseResult } from '../../hooks/useCommittedInput'
import { MAX_ANNUAL_INCOME } from '../../services/defaults'
import { formatCurrency } from '../../utils/format'
import { AffixInput, FIELD_CLASS, formatGrouped, parseDigits } from './fields'

interface IncomeFieldProps {
  value: number | null
  onCommit: (value: number | null) => void
}

function parseIncome(text: string): ParseResult<number | null> {
  const parsed = parseDigits(text)
  if (parsed !== null && parsed > MAX_ANNUAL_INCOME) {
    return { error: `Enter an income of ${formatCurrency(MAX_ANNUAL_INCOME)} or less.` }
  }
  return { value: parsed === 0 ? null : parsed }
}

export default function IncomeField({ value, onCommit }: IncomeFieldProps) {
  const id = useId()
  const errorId = `${id}-error`
  const { error, inputProps } = useCommittedInput({ value, parse: parseIncome, format: formatGrouped, onCommit })

  return (
    <div>
      <label htmlFor="annual-income" className="mb-1 block text-sm font-medium text-gray-700">Annual income (before tax)</label>
      <AffixInput prefix="$">
        <input
          id="annual-income"
          type="text"
          inputMode="numeric"
          placeholder="100,000"
          aria-describedby={error ? errorId : undefined}
          {...inputProps}
          className={`${FIELD_CLASS} pl-7 ${error ? 'border-red-500' : ''}`}
        />
      </AffixInput>
      {error && (
        <p id={errorId} role="alert" className="mt-1 text-xs text-red-600">{error}</p>
      )}
      {!error && value !== null && value > 0 && (
        <div className="mt-1 text-xs text-gray-600">
          Monthly gross: <span className="font-semibold text-blue-700">{formatCurrency(value / 12)}</span>
        </div>
      )}
    </div>
  )
}
