import { useId } from 'react'
import { useCommittedInput, type ParseResult } from '../../hooks/useCommittedInput'
import { MAX_ANNUAL_INCOME } from '../../services/defaults'
import { formatCurrency } from '../../utils/format'
import InfoTip from '../InfoTip'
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
      <div className="mb-1 flex min-h-6 items-center gap-1">
        <label htmlFor="annual-income" className="text-sm font-medium text-gray-800">Annual income (before tax)</label>
        {!error && value !== null && value > 0 && (
          <InfoTip label="About your monthly gross income">
            Monthly gross: <span className="font-semibold">{formatCurrency(value / 12)}</span>. Your income divided by 12, before any tax.
          </InfoTip>
        )}
      </div>
      <AffixInput prefix="$">
        <input
          id="annual-income"
          type="text"
          inputMode="numeric"
          placeholder="e.g. 100,000"
          aria-describedby={error ? errorId : undefined}
          {...inputProps}
          className={`${FIELD_CLASS} pl-7 ${error ? 'border-red-500' : ''}`}
        />
      </AffixInput>
      {error && (
        <p id={errorId} role="alert" className="mt-1 text-xs text-red-600">{error}</p>
      )}
    </div>
  )
}
