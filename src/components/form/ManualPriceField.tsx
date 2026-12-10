import { useState } from 'react'
import { formatMoneyLive } from '../../utils/liveMoney'
import { useCommittedInput } from '../../hooks/useCommittedInput'
import { formatCurrency } from '../../utils/format'
import { parseMoneyField } from '../../utils/parseMoney'
import { AffixInput, FIELD_CLASS, formatGrouped } from './fields'

interface ManualPriceFieldProps {
  manualMaxPrice: number | null
  calculatedMaxPrice: number
  onChange: (manualMaxPrice: number | null) => void
}

export default function ManualPriceField({ manualMaxPrice, calculatedMaxPrice, onChange }: ManualPriceFieldProps) {
  const [manual, setManual] = useState(manualMaxPrice !== null)
  const { error, inputProps } = useCommittedInput<number | null>({
    value: manualMaxPrice,
    parse: (text) => {
      const parsed = parseMoneyField(text, { keptValue: manualMaxPrice })
      return 'value' in parsed ? { value: parsed.value || null } : parsed
    },
    format: formatGrouped,
    onCommit: onChange,
    liveFormat: formatMoneyLive,
  })

  function toggle(enabled: boolean) {
    setManual(enabled)
    onChange(enabled ? calculatedMaxPrice : null)
  }

  return (
    <>
      <div className="border-t border-blue-200 pt-2">
        <label className="group flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={manual}
            onChange={(e) => toggle(e.target.checked)}
            className="h-4 w-4 cursor-pointer accent-blue-600"
          />
          <span className="text-sm text-gray-800">Set max price manually</span>
        </label>
      </div>
      {manual ? (
        <div>
          <label htmlFor="manual-max-price" className="mb-1 block text-xs font-medium text-gray-700">Max home price</label>
          <AffixInput prefix="$">
            <input
              id="manual-max-price"
              type="text"
              inputMode="numeric"
              placeholder="500,000"
              aria-describedby={error ? 'manual-max-price-error' : undefined}
              {...inputProps}
              className={`${FIELD_CLASS} pl-7 ${error ? 'border-red-500' : ''}`}
            />
          </AffixInput>
          {error && <p id="manual-max-price-error" role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
          <div className="mt-1 text-xs text-gray-500">Calculated lender max: {formatCurrency(calculatedMaxPrice)}</div>
        </div>
      ) : (
        <div className="flex justify-between text-sm">
          <span className="text-gray-600">Lender max price</span>
          <span className="font-semibold text-gray-900">{formatCurrency(calculatedMaxPrice)}</span>
        </div>
      )}
    </>
  )
}
