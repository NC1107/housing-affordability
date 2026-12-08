import { useState } from 'react'
import { useCommittedInput } from '../../hooks/useCommittedInput'
import { formatCurrency } from '../../utils/format'
import { AffixInput, FIELD_CLASS, formatGrouped, parseDigits } from './fields'

interface ManualPriceFieldProps {
  manualMaxPrice: number | null
  calculatedMaxPrice: number
  onChange: (manualMaxPrice: number | null) => void
}

export default function ManualPriceField({ manualMaxPrice, calculatedMaxPrice, onChange }: ManualPriceFieldProps) {
  const [manual, setManual] = useState(manualMaxPrice !== null)
  const { inputProps } = useCommittedInput<number | null>({
    value: manualMaxPrice,
    parse: (text) => ({ value: parseDigits(text) || null }),
    format: formatGrouped,
    onCommit: onChange,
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
          <span className="text-xs font-medium text-gray-700 group-hover:text-gray-900">Set max price manually</span>
        </label>
      </div>
      {manual ? (
        <div>
          <label htmlFor="manual-max-price" className="mb-1 block text-xs text-gray-600">Max home price</label>
          <AffixInput prefix="$">
            <input
              id="manual-max-price"
              type="text"
              inputMode="numeric"
              placeholder="500,000"
              {...inputProps}
              className={`${FIELD_CLASS} pl-7`}
            />
          </AffixInput>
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
